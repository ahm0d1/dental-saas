<?php

declare(strict_types=1);

namespace App\Import\Patients;

/**
 * Completed years as of a clinic-local calendar day.
 * A 29 February birthday is reached on 1 March in years that are not leap years.
 */
final class AgeCalculator
{
    public static function completedYears(string $dob, string $today): int
    {
        $birth = CivilDate::parse($dob);
        $now = CivilDate::parse($today);

        if ($birth === null || $now === null) {
            return 0;
        }

        [$year, $month, $day] = $birth;
        [$todayYear, $todayMonth, $todayDay] = $now;
        $age = $todayYear - $year;
        $birthdayMonth = $month;
        $birthdayDay = $day;

        if ($month === 2 && $day === 29 && ! CivilDate::isLeap($todayYear)) {
            $birthdayMonth = 3;
            $birthdayDay = 1;
        }

        if ($todayMonth < $birthdayMonth || ($todayMonth === $birthdayMonth && $todayDay < $birthdayDay)) {
            $age--;
        }

        return $age;
    }
}
