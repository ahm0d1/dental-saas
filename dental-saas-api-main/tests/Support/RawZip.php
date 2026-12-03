<?php

declare(strict_types=1);

namespace Tests\Support;

/**
 * Hand-built ZIP bytes for hostile fixtures. Headers can lie on purpose.
 */
final class RawZip
{
    /**
     * @param  list<array{name: string, data: string, method?: int, declared?: int, compressed?: string}>  $entries
     */
    public static function make(array $entries): string
    {
        $locals = '';
        $central = '';
        $offset = 0;

        foreach ($entries as $entry) {
            $name = $entry['name'];
            $method = $entry['method'] ?? 0;
            $payload = $entry['compressed'] ?? ($method === 8 ? (string) gzdeflate($entry['data']) : $entry['data']);
            $crc = (int) sprintf('%u', crc32($entry['data']));
            $compSize = strlen($payload);
            $uncomp = $entry['declared'] ?? strlen($entry['data']);
            $nameLen = strlen($name);
            $local = pack('VvvvvvVVVvv', 0x04034B50, 20, 0, $method, 0, 0, $crc, $compSize, $uncomp, $nameLen, 0).$name.$payload;
            $locals .= $local;
            $central .= pack(
                'VvvvvvvVVVvvvvvVV',
                0x02014B50,
                20,
                20,
                0,
                $method,
                0,
                0,
                $crc,
                $compSize,
                $uncomp,
                $nameLen,
                0,
                0,
                0,
                0,
                0,
                $offset,
            ).$name;
            $offset += strlen($local);
        }

        $count = count($entries);

        return $locals.$central.pack('VvvvvVVv', 0x06054B50, 0, 0, $count, $count, strlen($central), $offset, 0);
    }
}
