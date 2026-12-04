<?php

declare(strict_types=1);

namespace App\Import\Xlsx;

use App\Import\Deadline;
use App\Import\ImportFailure;
use App\Import\ImportLimits;

/**
 * Reads a ZIP archive from a byte string. Nothing is written to disk.
 * Uncompressed size is counted from the bytes inflate() actually returns,
 * because the sizes in the ZIP headers can be forged. Inflating an entry stops
 * as soon as it passes the smallest of: the per-entry limit, what is left of the
 * total limit, its declared size, and its compressed size times the ratio limit.
 */
final class InMemoryZip
{
    /**
     * @return array<string, string> entry name => uncompressed bytes
     */
    public static function extract(string $bytes, ImportLimits $limits, Deadline $deadline): array
    {
        $length = strlen($bytes);

        if ($length < 22 || substr($bytes, 0, 4) !== "PK\x03\x04") {
            throw new ImportFailure('not_xlsx', hostile: true);
        }

        $eocd = self::findEocd($bytes);
        $header = unpack('Vsig/vdisk/vcdDisk/vdiskEntries/vtotal/VcdSize/VcdOffset/vcomment', substr($bytes, $eocd, 22));

        if ($header === false || $header['disk'] !== 0 || $header['cdDisk'] !== 0) {
            throw new ImportFailure('damaged');
        }

        $total = (int) $header['total'];

        if ($total < 1) {
            throw new ImportFailure('not_xlsx', hostile: true);
        }

        if ($total > $limits->maxZipEntries) {
            throw new ImportFailure('too_complex', params: ['max' => $limits->maxZipEntries]);
        }

        $cdOffset = (int) $header['cdOffset'];
        $cdSize = (int) $header['cdSize'];

        if ($cdOffset < 0 || $cdSize < 0 || $cdOffset + $cdSize > $eocd) {
            throw new ImportFailure('damaged');
        }

        /** @var list<array{name: string, method: int, flags: int, crc: int, compSize: int, uncompSize: int, localOffset: int}> $catalog */
        $catalog = [];
        $declaredTotal = 0;
        $offset = $cdOffset;
        $seen = [];

        for ($index = 0; $index < $total; $index++) {
            $deadline->check();

            if ($offset + 46 > $length || substr($bytes, $offset, 4) !== "PK\x01\x02") {
                throw new ImportFailure('damaged');
            }

            $central = unpack(
                'vversionMade/vversionNeeded/vflags/vmethod/vtime/vdate/Vcrc/VcompSize/VuncompSize/vnameLen/vextraLen/vcommentLen/vdiskStart/vinternal/Vexternal/VlocalOffset',
                substr($bytes, $offset + 4, 42),
            );

            if ($central === false) {
                throw new ImportFailure('damaged');
            }

            $nameLen = (int) $central['nameLen'];
            $extraLen = (int) $central['extraLen'];
            $commentLen = (int) $central['commentLen'];
            $nameStart = $offset + 46;

            if ($nameStart + $nameLen + $extraLen + $commentLen > $length) {
                throw new ImportFailure('damaged');
            }

            $rawName = substr($bytes, $nameStart, $nameLen);
            $offset = $nameStart + $nameLen + $extraLen + $commentLen;
            $isDirectory = str_ends_with($rawName, '/');
            $name = self::safeName($rawName);

            if ($name === null) {
                throw new ImportFailure('zip_slip', hostile: true);
            }

            if (isset($seen[$name])) {
                throw new ImportFailure('zip_duplicate', hostile: true);
            }

            $seen[$name] = true;

            if (((int) $central['flags'] & 1) === 1) {
                throw new ImportFailure('encrypted_zip');
            }

            if (self::isSymlink((int) $central['versionMade'], (int) $central['external'])) {
                throw new ImportFailure('zip_slip', hostile: true);
            }

            $method = (int) $central['method'];

            if (! in_array($method, [0, 8], true)) {
                throw new ImportFailure('damaged');
            }

            $compSize = (int) $central['compSize'];
            $uncompSize = (int) $central['uncompSize'];

            if ($compSize === 0xFFFFFFFF || $uncompSize === 0xFFFFFFFF || $compSize < 0 || $uncompSize < 0) {
                throw new ImportFailure('unsupported');
            }

            if ($uncompSize > $limits->maxEntryUncompressedBytes) {
                throw new ImportFailure('too_large', params: ['max' => $limits->maxEntryUncompressedBytes]);
            }

            $declaredTotal += $uncompSize;

            if ($declaredTotal > $limits->maxUncompressedBytes) {
                throw new ImportFailure('too_large', params: ['max' => $limits->maxUncompressedBytes]);
            }

            if ($isDirectory) {
                continue;
            }

            $catalog[] = [
                'name' => $name,
                'method' => $method,
                'flags' => (int) $central['flags'],
                'crc' => (int) $central['crc'],
                'compSize' => $compSize,
                'uncompSize' => $uncompSize,
                'localOffset' => (int) $central['localOffset'],
            ];
        }

        $entries = [];
        $actualTotal = 0;

        foreach ($catalog as $entry) {
            $deadline->check();
            $budget = min(
                $limits->maxEntryUncompressedBytes,
                $limits->maxUncompressedBytes - $actualTotal,
                $entry['uncompSize'],
                $entry['compSize'] * $limits->maxCompressionRatio,
            );
            $inflated = self::readEntry($bytes, $entry, $budget, $deadline);
            $actual = strlen($inflated);
            $actualTotal += $actual;

            if ($actual > $limits->maxEntryUncompressedBytes || $actualTotal > $limits->maxUncompressedBytes) {
                throw new ImportFailure('zip_bomb', hostile: true);
            }

            $compressedSize = $entry['compSize'];

            if ($compressedSize === 0 && $actual > 0) {
                throw new ImportFailure('zip_bomb', hostile: true);
            }

            if ($compressedSize > 0 && ($actual / $compressedSize) > $limits->maxCompressionRatio) {
                throw new ImportFailure('zip_bomb', hostile: true);
            }

            if ($actual > $entry['uncompSize']) {
                throw new ImportFailure('zip_bomb', hostile: true);
            }

            $entries[$entry['name']] = $inflated;
        }

        return $entries;
    }

    /**
     * @param  array{name: string, method: int, flags: int, crc: int, compSize: int, uncompSize: int, localOffset: int}  $entry
     * @param  int  $budget  most bytes the entry may inflate to
     */
    private static function readEntry(string $bytes, array $entry, int $budget, Deadline $deadline): string
    {
        $length = strlen($bytes);
        $local = $entry['localOffset'];

        if ($local < 0 || $local + 30 > $length || substr($bytes, $local, 4) !== "PK\x03\x04") {
            throw new ImportFailure('damaged');
        }

        $localHeader = unpack('vversion/vflags/vmethod/vtime/vdate/Vcrc/Vcomp/Vuncomp/vnameLen/vextraLen', substr($bytes, $local + 4, 26));

        if ($localHeader === false) {
            throw new ImportFailure('damaged');
        }

        if (((int) $localHeader['flags'] & 1) === 1) {
            throw new ImportFailure('encrypted_zip');
        }

        $dataStart = $local + 30 + (int) $localHeader['nameLen'] + (int) $localHeader['extraLen'];

        if ($dataStart + $entry['compSize'] > $length) {
            throw new ImportFailure('damaged');
        }

        $compressed = substr($bytes, $dataStart, $entry['compSize']);

        if ($entry['method'] === 0) {
            if ($entry['compSize'] !== $entry['uncompSize']) {
                throw new ImportFailure('damaged');
            }

            $out = $compressed;
        } else {
            $out = self::inflate($compressed, $budget, $deadline);
        }

        $actualCrc = (int) sprintf('%u', crc32($out));

        if ($actualCrc !== $entry['crc']) {
            throw new ImportFailure('damaged');
        }

        return $out;
    }

    private static function inflate(string $compressed, int $limit, Deadline $deadline): string
    {
        $context = inflate_init(ZLIB_ENCODING_RAW);

        if ($context === false) {
            throw new ImportFailure('damaged');
        }

        $out = '';
        $offset = 0;
        $length = strlen($compressed);

        while ($offset < $length) {
            $deadline->check();
            $chunk = substr($compressed, $offset, 1024);
            $offset += strlen($chunk);
            $piece = inflate_add($context, $chunk, $offset >= $length ? ZLIB_FINISH : ZLIB_NO_FLUSH);

            if (! is_string($piece)) {
                throw new ImportFailure('damaged');
            }

            $out .= $piece;

            if (strlen($out) > $limit) {
                throw new ImportFailure('zip_bomb', hostile: true);
            }
        }

        return $out;
    }

    private static function findEocd(string $bytes): int
    {
        $length = strlen($bytes);
        $stop = max(0, $length - 65557);

        for ($index = $length - 22; $index >= $stop; $index--) {
            if (substr($bytes, $index, 4) !== "PK\x05\x06") {
                continue;
            }

            $comment = unpack('v', substr($bytes, $index + 20, 2));

            if ($comment !== false && $index + 22 + (int) $comment[1] === $length) {
                return $index;
            }
        }

        throw new ImportFailure('damaged');
    }

    private static function safeName(string $name): ?string
    {
        if ($name === '' || str_contains($name, "\0") || ! mb_check_encoding($name, 'UTF-8')) {
            return null;
        }

        if (str_contains($name, '\\') || preg_match('/^[A-Za-z]:/', $name) === 1 || str_starts_with($name, '/')) {
            return null;
        }

        $parts = [];

        foreach (explode('/', $name) as $part) {
            if ($part === '' || $part === '.') {
                continue;
            }

            if ($part === '..') {
                return null;
            }

            $parts[] = $part;
        }

        $safe = implode('/', $parts);

        return $safe === '' ? null : $safe;
    }

    private static function isSymlink(int $versionMade, int $external): bool
    {
        if (($versionMade >> 8) !== 3) {
            return false;
        }

        return (($external >> 16) & 0xF000) === 0xA000;
    }
}
