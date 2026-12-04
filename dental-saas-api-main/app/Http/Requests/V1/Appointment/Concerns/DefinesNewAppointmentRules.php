<?php

namespace App\Http\Requests\V1\Appointment\Concerns;

use App\Enums\AppointmentType;
use App\Enums\UserRole;
use App\Models\User;
use Illuminate\Validation\Rule;

trait DefinesNewAppointmentRules
{
    /**
     * @return array<string, mixed>
     */
    protected function newAppointmentFieldRules(): array
    {
        return [
            'patient_id' => [
                'required',
                Rule::exists('patients', 'id')->where(function ($query) {
                    $query->where('tenant_id', $this->user()->tenant_id);
                }),
            ],
            'doctor_id' => [
                'required',
                Rule::exists('users', 'id')->where(function ($query) {
                    User::constrainUsersWithClinicRole($query, (string) $this->user()->tenant_id, UserRole::DOCTOR->value);
                }),
            ],
            'patient_treatment_ids' => ['sometimes', 'array'],
            'patient_treatment_ids.*' => [
                'uuid',
                // Same clinic and the same patient as the booking.
                Rule::exists('patient_treatments', 'id')->where(function ($query) {
                    $query->where('tenant_id', $this->user()->tenant_id)
                        ->where('patient_id', (string) $this->input('patient_id'));
                }),
            ],
            'scheduled_at' => ['required', 'date'],
            'duration_minutes' => ['nullable', 'integer', 'min:1', 'required_without:service_id'],
            'appointment_type' => ['required', Rule::enum(AppointmentType::class)],
            'notes' => ['nullable', 'string'],
            ...$this->serviceFieldRules(),
        ];
    }

    protected function prepareNewAppointmentDefaults(): void
    {
        if (! $this->filled('appointment_type')) {
            $this->merge(['appointment_type' => AppointmentType::CONSULTATION->value]);
        }

        $this->mergeServiceDurationDefault();
    }
}
