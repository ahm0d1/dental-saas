<?php

declare(strict_types=1);

namespace App\Import\Xlsx;

use App\Import\ImportLimits;
use App\Import\TextSanitizer;

/**
 * The extension is necessary and not sufficient. The bytes are checked separately.
 */
final class FileNameGuard
{
    /** @var list<string> */
    private const DANGEROUS = [
        'php', 'phtml', 'php3', 'php4', 'php5', 'php7', 'php8', 'phar', 'pht',
        'exe', 'dll', 'so', 'dylib', 'bin', 'scr', 'msi', 'com', 'bat', 'cmd', 'sh', 'bash', 'ps1', 'vbs', 'vbe',
        'js', 'mjs', 'cjs', 'jsx', 'html', 'htm', 'xhtml', 'svg', 'xml', 'xsl',
        'jar', 'apk', 'war', 'zip', 'rar', '7z', 'gz', 'gzip',
        'xlsm', 'xls', 'xlsb', 'xltx', 'xltm', 'xlam', 'ods', 'csv',
        'doc', 'docx', 'ppt', 'pptx', 'pdf', 'hta', 'lnk', 'wasm',
        'py', 'rb', 'pl', 'cgi', 'asp', 'aspx', 'jsp', 'iso', 'dmg', 'elf',
    ];

    /**
     * @return array{ok: bool, code: ?string, hostile: bool, display: string}
     */
    public static function check(string $original, ImportLimits $limits): array
    {
        $display = self::displayName($original, $limits);

        if ($original === '' || str_contains($original, "\0") || str_contains($original, '%00')) {
            return self::reject('hostile_name', true, $display);
        }

        if (preg_match('/[\/\\\\]/', $original) === 1 || preg_match('/(^|\/|\\\\)\.\.($|\/|\\\\)/', $original) === 1) {
            return self::reject('hostile_name', true, $display);
        }

        if (preg_match('/[\x00-\x1F\x7F]/', $original) === 1) {
            return self::reject('hostile_name', true, $display);
        }

        if (preg_match('/[\x{200B}\x{200E}\x{200F}\x{202A}-\x{202E}\x{2060}\x{2066}-\x{2069}\x{FEFF}]/u', $original) === 1) {
            return self::reject('hostile_name', true, $display);
        }

        if (mb_strlen($original) > $limits->maxFileNameLength) {
            return self::reject('name_too_long', false, $display);
        }

        $base = str_replace(['．', '。'], '.', $display);
        $parts = explode('.', $base);

        if (count($parts) < 2) {
            return self::reject('wrong_extension', false, $display);
        }

        $extension = strtolower((string) array_pop($parts));

        if ($extension !== 'xlsx') {
            return self::reject('wrong_extension', false, $display);
        }

        foreach ($parts as $part) {
            if ($part !== '' && in_array(strtolower($part), self::DANGEROUS, true)) {
                return self::reject('hostile_name', true, $display);
            }
        }

        return ['ok' => true, 'code' => null, 'hostile' => false, 'display' => $display];
    }

    public static function displayName(string $original, ImportLimits $limits): string
    {
        $base = basename(str_replace('\\', '/', str_replace("\0", '', $original)));
        $base = TextSanitizer::stripInvisibles($base);
        $base = TextSanitizer::stripControls($base);
        $base = trim($base);

        if ($base === '' || $base === '.' || $base === '..') {
            $base = 'upload.xlsx';
        }

        if (mb_strlen($base) > $limits->displayFileNameLength) {
            $base = mb_substr($base, 0, $limits->displayFileNameLength);
        }

        return $base;
    }

    /**
     * @return array{ok: bool, code: ?string, hostile: bool, display: string}
     */
    private static function reject(string $code, bool $hostile, string $display): array
    {
        return ['ok' => false, 'code' => $code, 'hostile' => $hostile, 'display' => $display];
    }
}
