<?php

namespace Database\Factories;

use App\Enums\WaitlistStatus;
use App\Models\Patient;
use App\Models\WaitlistEntry;
use Illuminate\Database\Eloquent\Factories\Factory;

/**
 * @extends Factory<WaitlistEntry>
 */
class WaitlistEntryFactory extends Factory
{
    protected $model = WaitlistEntry::class;

    public function definition(): array
    {
        return [
            'patient_id' => Patient::factory(),
            'preferred_doctor_id' => null,
            'treatment_template_id' => null,
            'date_from' => '2026-11-02',
            'date_to' => null,
            'time_from' => null,
            'time_to' => null,
            'duration_minutes' => 30,
            'status' => WaitlistStatus::WAITING,
            'appointment_id' => null,
            'notes' => null,
            'created_by' => null,
        ];
    }
}
