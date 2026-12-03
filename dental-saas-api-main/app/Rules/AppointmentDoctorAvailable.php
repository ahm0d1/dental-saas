<?php

namespace App\Rules;

use App\Services\Scheduling\AvailabilityService;
use Closure;
use Illuminate\Contracts\Validation\ValidationRule;
use Illuminate\Support\Carbon;

class AppointmentDoctorAvailable implements ValidationRule
{
    public function __construct(
        protected string $tenantId,
        protected string $doctorId,
        protected Carbon $scheduledAt,
        protected int $durationMinutes,
        protected ?string $ignoreAppointmentId = null,
    ) {}

    public function validate(string $attribute, mixed $value, Closure $fail): void
    {
        if ($message = $this->conflictMessage()) {
            $fail($message);
        }
    }

    public function conflictMessage(): ?string
    {
        return app(AvailabilityService::class)->doctorConflictMessage(
            $this->tenantId,
            $this->doctorId,
            $this->scheduledAt,
            $this->durationMinutes,
            $this->ignoreAppointmentId,
        );
    }
}
