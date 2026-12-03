<?php

declare(strict_types=1);

namespace App\Import\Xlsx;

/**
 * Builds an uncompressed ZIP in memory. Used for the template and the error report.
 * Excel opens stored (method 0) parts.
 */
final class StoredZip
{
    /**
     * @param  array<string, string>  $files
     */
    public static function create(array $files): string
    {
        $locals = '';
        $central = '';
        $offset = 0;

        foreach ($files as $name => $data) {
            $nameBytes = (string) $name;
            $crc = (int) sprintf('%u', crc32($data));
            $size = strlen($data);
            $nameLen = strlen($nameBytes);
            $local = pack('VvvvvvVVVvv', 0x04034B50, 20, 0x0800, 0, 0, 0, $crc, $size, $size, $nameLen, 0).$nameBytes.$data;
            $locals .= $local;
            $central .= pack(
                'VvvvvvvVVVvvvvvVV',
                0x02014B50,
                20,
                20,
                0x0800,
                0,
                0,
                0,
                $crc,
                $size,
                $size,
                $nameLen,
                0,
                0,
                0,
                0,
                0,
                $offset,
            ).$nameBytes;
            $offset += strlen($local);
        }

        $count = count($files);
        $cdSize = strlen($central);

        return $locals.$central.pack('VvvvvVVv', 0x06054B50, 0, 0, $count, $count, $cdSize, $offset, 0);
    }
}
