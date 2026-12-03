<?php

declare(strict_types=1);

namespace App\Import\Patients;

/**
 * Calendar dates as integers. No timezone, so a date cannot shift by a day
 * when the server is in Pacific/Auckland or America/Los_Angeles.
 */
final class CivilDate
{
    public static function isLeap(int $year): bool
    {
        return ($year % 4 === 0 && $year % 100 !== 0) || ($year % 400 === 0);
    }

    public static function isValid(int $year, int $month, int $day): bool
    {
        if ($month < 1 || $month > 12 || $day < 1 || $year < 1) {
            return false;
        }

        $lengths = [31, self::isLeap($year) ? 29 : 28, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31];

        return $day <= $lengths[$month - 1];
    }

    public static function format(int $year, int $month, int $day): string
    {
        return sprintf('%04d-%02d-%02d', $year, $month, $day);
    }

    /**
     * @return array{0: int, 1: int, 2: int}|null
     */
    public static function parse(string $iso): ?array
    {
        if (preg_match('/^(\d{4})-(\d{2})-(\d{2})$/', $iso, $match) !== 1) {
            return null;
        }

        $year = (int) $match[1];
        $month = (int) $match[2];
        $day = (int) $match[3];

        if (! self::isValid($year, $month, $day)) {
            return null;
        }

        return [$year, $month, $day];
    }

    /**
     * Days since 1970-01-01. Howard Hinnant's civil_from_days, integer arithmetic only.
     */
    public static function toEpochDay(int $year, int $month, int $day): int
    {
        $year -= $month <= 2 ? 1 : 0;
        $era = intdiv($year >= 0 ? $year : $year - 399, 400);
        $yearOfEra = $year - $era * 400;
        $dayOfYear = intdiv(153 * ($month > 2 ? $month - 3 : $month + 9) + 2, 5) + $day - 1;
        $dayOfEra = $yearOfEra * 365 + intdiv($yearOfEra, 4) - intdiv($yearOfEra, 100) + $dayOfYear;

        return $era * 146097 + $dayOfEra - 719468;
    }

    /**
     * @return array{0: int, 1: int, 2: int}
     */
    public static function fromEpochDay(int $epochDay): array
    {
        $z = $epochDay + 719468;
        $era = intdiv($z >= 0 ? $z : $z - 146096, 146097);
        $dayOfEra = $z - $era * 146097;
        $yearOfEra = intdiv($dayOfEra - intdiv($dayOfEra, 1460) + intdiv($dayOfEra, 36524) - intdiv($dayOfEra, 146096), 365);
        $year = $yearOfEra + $era * 400;
        $dayOfYear = $dayOfEra - (365 * $yearOfEra + intdiv($yearOfEra, 4) - intdiv($yearOfEra, 100));
        $monthPart = intdiv(5 * $dayOfYear + 2, 153);
        $day = $dayOfYear - intdiv(153 * $monthPart + 2, 5) + 1;
        $month = $monthPart < 10 ? $monthPart + 3 : $monthPart - 9;
        $year += $month <= 2 ? 1 : 0;

        return [$year, $month, $day];
    }
}
