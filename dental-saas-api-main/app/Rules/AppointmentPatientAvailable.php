<?php

namespace App\Rules;

use App\Services\Scheduling\AvailabilityService;
use Closure;
use Illuminate\Contracts\Validation\ValidationRule;
use Illuminate\Support\Carbon;

class AppointmentPatientAvailable implements ValidationRule
{
    public function __construct(
        protected string $tenantId,
        protected string $patientId,
        protected Carbon $scheduledAt,
        protected int $durationMinutes,
        protected ?string $ignoreAppointmentId = null,
        protected bool $portalPath = false,
    ) {}

    public function validate(string $attribute, mixed $value, Closure $fail): void
    {
        $message = app(AvailabilityService::class)->patientConflictMessage(
            $this->tenantId,
            $this->patientId,
            $this->scheduledAt,
            $this->durationMinutes,
            $this->ignoreAppointmentId,
            $this->portalPath,
        );

        if ($message !== null) {
            $fail($message);
        }
    }
}
