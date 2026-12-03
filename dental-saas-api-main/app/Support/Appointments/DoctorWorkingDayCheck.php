<?php

namespace App\Support\Appointments;

use App\Models\User;
use Illuminate\Support\Carbon;

class DoctorWorkingDayCheck
{
    public function violationMessage(Carbon $scheduledAt, string $doctorId): ?string
    {
        $workingDays = User::query()->find($doctorId)?->working_days;
        if (! is_array($workingDays)) {
            return null;
        }

        $weekday = strtolower(
            $scheduledAt->copy()->timezone((string) config('clinic.timezone', 'Africa/Cairo'))->englishDayOfWeek
        );

        if (in_array($weekday, $workingDays, true)) {
            return null;
        }

        return 'The selected date is not one of this doctor\'s working days.';
    }
}
