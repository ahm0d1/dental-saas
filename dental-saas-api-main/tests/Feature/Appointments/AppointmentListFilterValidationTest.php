<?php

namespace Tests\Feature\Appointments;

use App\Enums\AppointmentStatus;
use App\Enums\UserRole;
use App\Models\Appointment;
use App\Models\Patient;
use App\Models\User;
use Illuminate\Support\Carbon;
use PHPUnit\Framework\Attributes\DataProvider;
use Tests\TestCase;

class AppointmentListFilterValidationTest extends TestCase
{
    /**
     * @return array<string, array{0: string, 1: string}>
     */
    public static function malformedFilters(): array
    {
        return [
            'patient id' => ['patient_id=not-a-uuid', 'patient_id'],
            'doctor id' => ['doctor_id=123', 'doctor_id'],
            'status' => ['status=arrived', 'status'],
            'date from' => ['date_from=yesterday-ish', 'date_from'],
            'checked in to' => ['checked_in_to=31-31-2026', 'checked_in_to'],
            'started from' => ['started_from=soon', 'started_from'],
            'sort' => ['sort=patient_name', 'sort'],
            'per page' => ['per_page=abc', 'per_page'],
            'page' => ['page=0', 'page'],
        ];
    }

    #[DataProvider('malformedFilters')]
    public function test_a_malformed_filter_is_a_validation_error_not_a_server_error(string $query, string $field): void
    {
        $this->actingAsTenantUser(role: UserRole::RECEPTIONIST);

        $this->getJson('/api/v1/appointments?'.$query)
            ->assertUnprocessable()
            ->assertJsonValidationErrors($field);
    }

    public function test_the_filters_the_web_app_sends_still_work(): void
    {
        $this->actingAsTenantUser(role: UserRole::RECEPTIONIST);
        $doctor = User::factory()->doctor()->create();
        $patient = Patient::factory()->create();
        $start = Carbon::parse($this->scheduledAtWithinClinicHours());
        Appointment::factory()->create([
            'patient_id' => $patient->id,
            'doctor_id' => $doctor->id,
            'scheduled_at' => $start,
            'duration_minutes' => 30,
            'status' => AppointmentStatus::SCHEDULED,
        ]);

        $this->getJson('/api/v1/appointments?'.http_build_query([
            'doctor_id' => $doctor->id,
            'patient_id' => $patient->id,
            'status' => 'scheduled',
            'date_from' => $start->copy()->startOfDay()->toISOString(),
            'date_to' => $start->copy()->endOfDay()->toISOString(),
            'sort' => 'scheduled_at',
            'per_page' => 100,
            'page' => 1,
        ]))->assertOk()
            ->assertJsonCount(1, 'data.items');

        // Above 100 is capped, as before.
        $this->getJson('/api/v1/appointments?per_page=500')
            ->assertOk()
            ->assertJsonPath('data.meta.per_page', 100);
    }

    public function test_unresolved_rejects_a_malformed_page_size(): void
    {
        $this->actingAsTenantUser(role: UserRole::RECEPTIONIST);

        $this->getJson('/api/v1/appointments/unresolved?per_page=abc')
            ->assertUnprocessable()
            ->assertJsonValidationErrors('per_page');
    }
}
