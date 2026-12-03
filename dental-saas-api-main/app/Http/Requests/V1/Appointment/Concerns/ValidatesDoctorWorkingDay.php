<?php

namespace App\Http\Requests\V1\Appointment\Concerns;

use App\Support\Appointments\DoctorWorkingDayCheck;
use Illuminate\Support\Carbon;
use Illuminate\Validation\Validator;

trait ValidatesDoctorWorkingDay
{
    protected function rejectUnlessDoctorWorksOn(Validator $validator, Carbon $scheduledAt, string $doctorId): bool
    {
        $message = (new DoctorWorkingDayCheck)->violationMessage($scheduledAt, $doctorId);
        if ($message === null) {
            return true;
        }

        $validator->errors()->add('scheduled_at', $message);

        return false;
    }
}
