<?php

declare(strict_types=1);

namespace App\Import\Xlsx;

/**
 * Decides whether an OOXML number format is a calendar date, a time, or a plain number.
 * Magnitude is never used. A time-only format is not a date of birth.
 */
final class DateFormat
{
    public static function kind(int $numFmtId, ?string $formatCode): string
    {
        if (is_string($formatCode) && $formatCode !== '') {
            return self::kindFromCode($formatCode);
        }

        if (in_array($numFmtId, [18, 19, 20, 21, 45, 46, 47], true)) {
            return 'time';
        }

        if (
            ($numFmtId >= 14 && $numFmtId <= 17)
            || $numFmtId === 22
            || ($numFmtId >= 27 && $numFmtId <= 36)
            || ($numFmtId >= 50 && $numFmtId <= 58)
        ) {
            return 'date';
        }

        return 'general';
    }

    public static function kindFromCode(string $code): string
    {
        if (strcasecmp($code, 'General') === 0) {
            return 'general';
        }

        if (preg_match('/\[h+\]|\[m+\]|\[s+\]/i', $code) === 1) {
            return 'time';
        }

        $stripped = preg_replace('/"[^"]*"/', '', $code) ?? $code;
        $stripped = preg_replace('/\[[^\]]*\]/', '', $stripped) ?? $stripped;
        $stripped = preg_replace('/\\\\./', '', $stripped) ?? $stripped;
        $stripped = preg_replace('/AM\/PM|A\/P/i', '', $stripped) ?? $stripped;

        if (preg_match('/[yd]/i', $stripped) === 1) {
            return 'date';
        }

        if (preg_match('/h/i', $stripped) === 1 || preg_match('/s/i', $stripped) === 1) {
            return 'time';
        }

        if (preg_match('/m/i', $stripped) === 1) {
            return 'date';
        }

        return 'general';
    }
}
