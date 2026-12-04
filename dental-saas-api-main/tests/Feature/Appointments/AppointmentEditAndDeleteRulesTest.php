<?php

namespace Tests\Feature\Appointments;

use App\Enums\AppointmentStatus;
use App\Enums\UserRole;
use App\Models\Appointment;
use App\Models\Invoice;
use App\Models\Patient;
use App\Models\Tenant;
use App\Models\User;
use App\Services\Scheduling\BookingLifecycleService;
use Illuminate\Database\Events\QueryExecuted;
use Illuminate\Support\Carbon;
use Illuminate\Support\Facades\DB;
use Tests\TestCase;

class AppointmentEditAndDeleteRulesTest extends TestCase
{
    public function test_an_appointment_with_an_invoice_cannot_be_deleted(): void
    {
        $this->actingAsTenantUser(role: UserRole::OWNER);
        $appointment = $this->appointment(AppointmentStatus::CHECKED_IN);
        Invoice::factory()->create([
            'patient_id' => $appointment->patient_id,
            'appointment_id' => $appointment->id,
        ]);

        $this->deleteJson("/api/v1/appointments/{$appointment->id}")
            ->assertUnprocessable()
            ->assertJsonValidationErrors('appointment');

        $this->assertDatabaseHas('appointments', ['id' => $appointment->id]);
    }

    public function test_a_deleted_invoice_still_blocks_deleting_the_appointment(): void
    {
        $this->actingAsTenantUser(role: UserRole::OWNER);
        $appointment = $this->appointment(AppointmentStatus::CANCELLED);
        Invoice::factory()->create([
            'patient_id' => $appointment->patient_id,
            'appointment_id' => $appointment->id,
        ])->delete();

        $this->deleteJson("/api/v1/appointments/{$appointment->id}")
            ->assertUnprocessable()
            ->assertJsonValidationErrors('appointment');

        $this->assertDatabaseHas('appointments', ['id' => $appointment->id]);
    }

    public function test_an_appointment_without_records_can_still_be_deleted(): void
    {
        $this->actingAsTenantUser(role: UserRole::OWNER);
        $appointment = $this->appointment(AppointmentStatus::SCHEDULED);

        $this->deleteJson("/api/v1/appointments/{$appointment->id}")->assertOk();

        $this->assertDatabaseMissing('appointments', ['id' => $appointment->id]);
    }

    public function test_cancelled_and_no_show_appointments_cannot_be_edited(): void
    {
        $this->actingAsTenantUser(role: UserRole::RECEPTIONIST);

        foreach ([AppointmentStatus::CANCELLED, AppointmentStatus::NO_SHOW] as $status) {
            $appointment = $this->appointment($status);

            $this->putJson("/api/v1/appointments/{$appointment->id}", ['notes' => 'changed'])
                ->assertUnprocessable()
                ->assertJsonValidationErrors('status');

            $this->assertNull($appointment->fresh()->notes);
        }
    }

    public function test_notes_can_change_while_the_visit_is_in_progress_even_with_the_full_form(): void
    {
        $this->actingAsTenantUser(role: UserRole::RECEPTIONIST);
        $appointment = $this->appointment(AppointmentStatus::IN_PROGRESS);

        // The edit form sends every field with its current value.
        $this->putJson("/api/v1/appointments/{$appointment->id}", [
            'patient_id' => $appointment->patient_id,
            'doctor_id' => $appointment->doctor_id,
            'scheduled_at' => $appointment->scheduled_at->toIso8601String(),
            'duration_minutes' => $appointment->duration_minutes,
            'fee' => null,
            'notes' => 'Patient asked for a short break',
            'patient_treatment_ids' => [],
        ])->assertOk()
            ->assertJsonPath('data.notes', 'Patient asked for a short break');
    }

    public function test_the_time_cannot_change_while_the_visit_is_in_progress(): void
    {
        $this->actingAsTenantUser(role: UserRole::RECEPTIONIST);
        $appointment = $this->appointment(AppointmentStatus::IN_PROGRESS);
        $original = $appointment->scheduled_at->copy();

        $this->putJson("/api/v1/appointments/{$appointment->id}", [
            'scheduled_at' => $this->scheduledAtWithinClinicHours(3, '12:00'),
        ])->assertUnprocessable()
            ->assertJsonValidationErrors('status');

        $this->assertTrue($appointment->fresh()->scheduled_at->equalTo($original));
    }

    public function test_booking_locks_the_patient_after_the_doctor(): void
    {
        $this->actingAsTenantUser(role: UserRole::RECEPTIONIST);
        $patient = Patient::factory()->create();
        $doctor = User::factory()->doctor()->create();

        $locks = $this->recordAdvisoryLocks();
        $this->postJson('/api/v1/appointments', [
            'patient_id' => $patient->id,
            'doctor_id' => $doctor->id,
            'scheduled_at' => $this->scheduledAtWithinClinicHours(),
            'duration_minutes' => 30,
        ])->assertCreated();

        $keys = $locks();
        $doctorLock = array_search($doctor->id, $keys, true);
        $patientLock = array_search('patient:'.$patient->id, $keys, true);

        $this->assertNotFalse($doctorLock, 'The doctor lock was not taken.');
        $this->assertNotFalse($patientLock, 'The patient lock was not taken.');
        $this->assertGreaterThan($doctorLock, $patientLock);
    }

    public function test_the_same_patient_cannot_be_booked_with_two_doctors_at_the_same_time(): void
    {
        $this->actingAsTenantUser(role: UserRole::RECEPTIONIST);
        $patient = Patient::factory()->create();
        $firstDoctor = User::factory()->doctor()->create();
        $secondDoctor = User::factory()->doctor()->create();
        $slot = $this->scheduledAtWithinClinicHours();

        // The other booking commits while this request waits for the patient lock.
        $fired = false;
        DB::connection()->beforeExecuting(function (string $sql, array $bindings) use (&$fired, $patient, $firstDoctor, $slot): void {
            if ($fired || ! in_array('patient:'.$patient->id, $bindings, true)) {
                return;
            }
            $fired = true;
            Appointment::factory()->create([
                'patient_id' => $patient->id,
                'doctor_id' => $firstDoctor->id,
                'scheduled_at' => Carbon::parse($slot),
                'duration_minutes' => 30,
                'status' => AppointmentStatus::SCHEDULED,
            ]);
        });

        $this->postJson('/api/v1/appointments', [
            'patient_id' => $patient->id,
            'doctor_id' => $secondDoctor->id,
            'scheduled_at' => $slot,
            'duration_minutes' => 30,
        ])->assertUnprocessable()
            ->assertJsonValidationErrors('patient_id');

        $this->assertTrue($fired, 'The patient lock was not taken.');
        $this->assertDatabaseMissing('appointments', ['doctor_id' => $secondDoctor->id]);
    }

    public function test_portal_bookings_do_not_lock_the_shared_placeholder_patient(): void
    {
        $tenant = Tenant::factory()->create(['working_hours' => null]);
        $this->actingAsTenantUser($tenant, UserRole::OWNER);
        $doctor = User::factory()->doctor()->create();
        Carbon::setTestNow(Carbon::parse('2027-01-20 09:00:00', 'Africa/Cairo')->utc());

        $locks = $this->recordAdvisoryLocks();
        app(BookingLifecycleService::class)->createPending(
            (string) $tenant->id,
            $doctor->id,
            Carbon::parse('2027-01-20 11:00:00', 'Africa/Cairo')->utc(),
            30,
            'Sara Ali',
            '01012345678',
            true,
        );

        $patientLocks = array_filter($locks(), fn (string $key): bool => str_starts_with($key, 'patient:'));
        $this->assertSame([], array_values($patientLocks));
        Carbon::setTestNow();
    }

    private function appointment(AppointmentStatus $status): Appointment
    {
        return Appointment::factory()->create([
            'patient_id' => Patient::factory()->create()->id,
            'doctor_id' => User::factory()->doctor()->create()->id,
            'scheduled_at' => Carbon::parse($this->scheduledAtWithinClinicHours()),
            'duration_minutes' => 30,
            'status' => $status,
            'notes' => null,
        ]);
    }

    /**
     * @return callable(): list<string> the advisory lock keys, in order
     */
    private function recordAdvisoryLocks(): callable
    {
        $keys = [];
        DB::listen(function (QueryExecuted $query) use (&$keys): void {
            if (str_contains($query->sql, 'pg_advisory_xact_lock')) {
                $keys[] = (string) ($query->bindings[0] ?? '');
            }
        });

        return function () use (&$keys): array {
            return $keys;
        };
    }
}
