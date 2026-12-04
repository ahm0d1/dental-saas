<?php

namespace Tests\Feature\Appointments;

use App\Enums\AppointmentStatus;
use App\Enums\UserRole;
use App\Models\Appointment;
use App\Models\Patient;
use App\Models\User;
use Illuminate\Database\QueryException;
use Illuminate\Support\Carbon;
use Illuminate\Support\Facades\DB;
use Tests\TestCase;

/**
 * The slot checks now skip appointments that end before the new start (end_at).
 * A long visit that started earlier and is still running must still block.
 */
class AppointmentSlotIndexTest extends TestCase
{
    public function test_a_doctor_busy_with_a_long_visit_that_started_earlier_cannot_be_booked(): void
    {
        $this->actingAsTenantUser(role: UserRole::RECEPTIONIST);
        $doctor = User::factory()->doctor()->create();
        $this->longVisit(['doctor_id' => $doctor->id]);

        $this->postJson('/api/v1/appointments', [
            'patient_id' => Patient::factory()->create()->id,
            'doctor_id' => $doctor->id,
            'scheduled_at' => $this->scheduledAtWithinClinicHours(1, '11:00'),
            'duration_minutes' => 30,
        ])->assertUnprocessable()
            ->assertJsonValidationErrors('doctor_id');
    }

    public function test_a_patient_in_a_long_visit_that_started_earlier_cannot_be_booked_again(): void
    {
        $this->actingAsTenantUser(role: UserRole::RECEPTIONIST);
        $patient = Patient::factory()->create();
        $this->longVisit(['patient_id' => $patient->id]);

        $this->postJson('/api/v1/appointments', [
            'patient_id' => $patient->id,
            'doctor_id' => User::factory()->doctor()->create()->id,
            'scheduled_at' => $this->scheduledAtWithinClinicHours(1, '11:00'),
            'duration_minutes' => 30,
        ])->assertUnprocessable()
            ->assertJsonValidationErrors('patient_id');
    }

    public function test_the_slot_right_after_a_visit_ends_is_free(): void
    {
        $this->actingAsTenantUser(role: UserRole::RECEPTIONIST);
        $doctor = User::factory()->doctor()->create();
        $this->longVisit(['doctor_id' => $doctor->id]);

        $this->postJson('/api/v1/appointments', [
            'patient_id' => Patient::factory()->create()->id,
            'doctor_id' => $doctor->id,
            'scheduled_at' => $this->scheduledAtWithinClinicHours(1, '12:00'),
            'duration_minutes' => 30,
        ])->assertCreated();
    }

    public function test_the_database_trigger_still_rejects_a_slot_inside_a_long_visit(): void
    {
        $this->actingAsTenantUser(role: UserRole::RECEPTIONIST);
        $doctor = User::factory()->doctor()->create();
        $visit = $this->longVisit(['doctor_id' => $doctor->id]);

        $this->expectException(QueryException::class);
        $this->expectExceptionMessage('This doctor already has an appointment during this time slot.');

        // Straight to the table, past every application check.
        DB::table('appointments')->insert([
            'id' => (string) str()->uuid(),
            'tenant_id' => $visit->tenant_id,
            'patient_id' => Patient::factory()->create()->id,
            'doctor_id' => $doctor->id,
            'scheduled_at' => Carbon::parse($this->scheduledAtWithinClinicHours(1, '11:00'))->utc(),
            'duration_minutes' => 30,
            'status' => AppointmentStatus::SCHEDULED->value,
            'appointment_type' => 'consultation',
            'created_at' => now(),
            'updated_at' => now(),
        ]);
    }

    public function test_the_slot_indexes_exist(): void
    {
        $indexes = collect(DB::select("SELECT indexname FROM pg_indexes WHERE tablename = 'appointments'"))
            ->pluck('indexname');

        foreach ([
            'appointments_tenant_doctor_end_at_idx',
            'appointments_tenant_patient_end_at_idx',
            'appointments_open_doctor_end_at_idx',
            'appointments_pending_expires_at_idx',
        ] as $index) {
            $this->assertContains($index, $indexes);
        }
        $this->assertNotContains('appointments_tenant_id_patient_id_index', $indexes);
    }

    /**
     * 10:00 to 12:00 tomorrow (clinic time), scheduled.
     *
     * @param  array<string, mixed>  $attributes
     */
    private function longVisit(array $attributes): Appointment
    {
        return Appointment::factory()->create(array_merge([
            'patient_id' => Patient::factory()->create()->id,
            'doctor_id' => User::factory()->doctor()->create()->id,
            'scheduled_at' => Carbon::parse($this->scheduledAtWithinClinicHours(1, '10:00')),
            'duration_minutes' => 120,
            'status' => AppointmentStatus::SCHEDULED,
        ], $attributes));
    }
}
