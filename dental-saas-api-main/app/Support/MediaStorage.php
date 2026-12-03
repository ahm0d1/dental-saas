<?php

namespace App\Support;

use Illuminate\Support\Facades\URL;

/**
 * Uploaded clinic files (x-rays, prescriptions, letterheads) live on this
 * server's own disk now, not on S3.
 *
 * The "media" disk is private: the only way in is the short-lived signed URL
 * built here (route media.show) or a controller that streams the file for an
 * authenticated request. A path alone never opens a patient's file.
 */
final class MediaStorage
{
    public const DISK = 'media';

    public static function temporaryUrl(?string $stored, int $minutes = 15): ?string
    {
        $path = self::key($stored);

        if ($path === null) {
            return null;
        }

        return URL::temporarySignedRoute(
            'media.show',
            now()->addMinutes($minutes),
            ['path' => $path],
        );
    }

    /**
     * Turn a stored value into a disk key. Accepts the key itself
     * ("xrays/...") or an absolute URL saved by an older release (an old S3
     * object URL, or a public /storage/... URL).
     */
    public static function key(?string $stored): ?string
    {
        return self::keyOn(self::DISK, $stored);
    }

    public static function keyOn(string $disk, ?string $stored): ?string
    {
        if (! is_string($stored) || $stored === '') {
            return null;
        }

        $path = str_contains($stored, '://') ? parse_url($stored, PHP_URL_PATH) : $stored;

        if (! is_string($path) || $path === '') {
            return null;
        }

        $path = ltrim($path, '/');

        foreach (self::prefixes($disk) as $prefix) {
            if (str_starts_with($path, $prefix.'/')) {
                return substr($path, strlen($prefix) + 1);
            }
        }

        return $path;
    }

    /**
     * Leading segments a URL puts in front of the disk key: an old S3 bucket
     * name, or a public disk's URL path such as "storage/avatars".
     *
     * @return list<string>
     */
    private static function prefixes(string $disk): array
    {
        $prefixes = [];

        $bucket = trim((string) config('filesystems.disks.'.$disk.'.bucket', ''), '/');

        if ($bucket !== '') {
            $prefixes[] = $bucket;
        }

        $url = (string) config('filesystems.disks.'.$disk.'.url', '');

        if ($url !== '') {
            $urlPath = parse_url($url, PHP_URL_PATH);
            $urlPath = is_string($urlPath) ? trim($urlPath, '/') : '';

            if ($urlPath !== '') {
                $prefixes[] = $urlPath;
            }
        }

        return $prefixes;
    }
}
