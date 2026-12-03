<?php

declare(strict_types=1);

namespace App\Import\Xlsx;

use App\Import\Patients\CivilDate;

/**
 * Excel serials are calendar dates, not instants. The 1900 system pretends 1900-02-29 exists.
 */
final class ExcelDate
{
    public static function toDate(int $serial, bool $date1904): ?string
    {
        if ($date1904) {
            if ($serial < 0) {
                return null;
            }

            $epoch = CivilDate::toEpochDay(1904, 1, 1) + $serial;
        } else {
            if ($serial <= 0 || $serial === 60) {
                return null;
            }

            $adjusted = $serial > 60 ? $serial - 1 : $serial;
            $epoch = CivilDate::toEpochDay(1899, 12, 31) + $adjusted;
        }

        [$year, $month, $day] = CivilDate::fromEpochDay($epoch);

        if (! CivilDate::isValid($year, $month, $day)) {
            return null;
        }

        return CivilDate::format($year, $month, $day);
    }

    /**
     * A small serial in a date-formatted cell is almost always an age typed into a Date column
     * (22 becomes 1900-01-22). Real dates of birth that pass the age limit are tens of thousands.
     */
    public static function looksLikeFormatMistake(int $serial, bool $date1904): bool
    {
        if ($date1904) {
            return $serial >= 0 && $serial < 31;
        }

        return $serial >= 1 && $serial <= 60;
    }
}
