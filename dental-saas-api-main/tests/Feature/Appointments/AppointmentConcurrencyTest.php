<?php

namespace Tests\Feature\Appointments;

use App\Actions\Appointments\BookAppointmentAction;
use App\Enums\AppointmentStatus;
use App\Enums\AppointmentType;
use App\Enums\UserRole;
use App\Events\PatientCheckedIn;
use App\Models\Appointment;
use App\Models\Patient;
use App\Models\Tenant;
use App\Models\User;
use App\Services\Scheduling\BookingLifecycleService;
use Illuminate\Database\Events\QueryExecuted;
use Illuminate\Support\Carbon;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Event;
use Illuminate\Validation\ValidationException;
use Laravel\Sanctum\Sanctum;
use PHPUnit\Framework\Attributes\Group;
use Tests\TestCase;

/**
 * Two requests on the same appointment at the same moment. A second request is
 * simulated by changing the row right when the first one takes its lock, so
 * the first request must decide on the locked row, not on the route model.
 */
#[Group('concurrency')]
class AppointmentConcurrencyTest extends TestCase
{
    public function test_check_in_is_rejected_when_the_appointment_was_cancelled_after_it_was_loaded(): void
    {
        $this->actingAsTenantUser(role: UserRole::RECEPTIONIST);
        $appointment = $this->scheduledAppointment();

        $this->whenTheLockIsTaken(fn () => DB::table('appointments')
            ->where('id', $appointment->id)
            ->update(['status' => AppointmentStatus::CANCELLED->value]));

        $this->patchJson("/api/v1/appointments/{$appointment->id}/status", ['status' => 'checked_in'])
            ->assertUnprocessable()
            ->assertJsonValidationErrors('status');

        $fresh = $appointment->fresh();
        $this->assertSame(AppointmentStatus::CANCELLED, $fresh->status);
        $this->assertNull($fresh->checked_in_at);
        $this->assertDatabaseCount('invoices', 0);
    }

    public function test_a_second_check_in_of_the_same_appointment_changes_nothing(): void
    {
        Event::fake([PatientCheckedIn::class]);
        $this->actingAsTenantUser(role: UserRole::RECEPTIONIST);
        $appointment = $this->scheduledAppointment();
        $firstCheckIn = Carbon::parse('2026-01-01 08:00:00 UTC');

        $this->whenTheLockIsTaken(fn () => DB::table('appointments')
            ->where('id', $appointment->id)
            ->update([
                'status' => AppointmentStatus::CHECKED_IN->value,
                'checked_in_at' => $firstCheckIn,
            ]));

        $this->patchJson("/api/v1/appointments/{$appointment->id}/status", ['status' => 'checked_in'])
            ->assertOk()
            ->assertJsonPath('data.status', 'checked_in');

        $this->assertTrue($appointment->fresh()->checked_in_at->equalTo($firstCheckIn));
        Event::assertNotDispatched(PatientCheckedIn::class);
    }

    public function test_status_change_takes_the_doctor_lock_before_the_row_lock(): void
    {
        $this->actingAsTenantUser(role: UserRole::RECEPTIONIST);
        $appointment = $this->scheduledAppointment();

        $queries = $this->recordQueries();
        $this->patchJson("/api/v1/appointments/{$appointment->id}/status", ['status' => 'checked_in'])
            ->assertOk();

        $this->assertDoctorLockBeforeRowLock($queries());
    }

    public function test_reschedule_takes_the_doctor_lock_before_the_row_lock(): void
    {
        $this->actingAsTenantUser(role: UserRole::RECEPTIONIST);
        $appointment = $this->scheduledAppointment();

        $queries = $this->recordQueries();
        $this->patchJson("/api/v1/appointments/{$appointment->id}", [
            'scheduled_at' => $this->scheduledAtWithinClinicHours(2, '12:00'),
        ])->assertOk();

        $this->assertDoctorLockBeforeRowLock($queries());
    }

    public function test_confirming_a_portal_booking_takes_the_doctor_lock_before_the_row_lock(): void
    {
        $tenant = Tenant::factory()->create(['working_hours' => null]);
        $owner = $this->actingAsTenantUser($tenant, UserRole::OWNER);
        $doctor = User::factory()->doctor()->create();
        $start = Carbon::parse('2027-01-20 11:00:00', 'Africa/Cairo')->utc();
        Carbon::setTestNow(Carbon::parse('2027-01-20 09:00:00', 'Africa/Cairo')->utc());

        $created = app(BookingLifecycleService::class)->createPending(
            (string) $tenant->id,
            $doctor->id,
            $start,
            30,
            'Sara Ali',
            '01012345678',
            true,
        );

        Sanctum::actingAs($owner);
        $queries = $this->recordQueries();
        $this->postJson('/api/v1/booking-requests/'.$created['appointment']->id.'/confirm', [
            'create_new' => true,
            'appointment_type' => 'consultation',
        ])->assertOk()
            ->assertJsonPath('data.status', 'scheduled');

        $this->assertDoctorLockBeforeRowLock($queries());
        Carbon::setTestNow();
    }

    public function test_checked_in_patient_can_move_to_a_doctor_who_has_a_scheduled_visit_then(): void
    {
        $this->actingAsTenantUser(role: UserRole::RECEPTIONIST);
        $replacement = User::factory()->doctor()->create();
        $appointment = $this->scheduledAppointment();

        Appointment::factory()->create([
            'patient_id' => Patient::factory()->create()->id,
            'doctor_id' => $replacement->id,
            'scheduled_at' => $appointment->scheduled_at,
            'duration_minutes' => 30,
            'status' => AppointmentStatus::SCHEDULED,
        ]);

        $this->patchJson("/api/v1/appointments/{$appointment->id}/status", ['status' => 'checked_in'])
            ->assertOk();

        $this->patchJson("/api/v1/appointments/{$appointment->id}/status", [
            'status' => 'checked_in',
            'doctor_id' => $replacement->id,
        ])->assertOk()
            ->assertJsonPath('data.doctor_id', $replacement->id);
    }

    public function test_booking_rejects_a_treatment_of_another_patient_and_saves_nothing(): void
    {
        [$tenant, $treatmentId] = $this->treatmentOfAnotherPatient();
        $this->actingAsTenantUser($tenant, UserRole::RECEPTIONIST);
        $patient = Patient::factory()->create();
        $doctor = User::factory()->doctor()->create();

        $this->postJson('/api/v1/appointments', [
            'patient_id' => $patient->id,
            'doctor_id' => $doctor->id,
            'scheduled_at' => $this->scheduledAtWithinClinicHours(),
            'duration_minutes' => 30,
            'appointment_type' => AppointmentType::TREATMENT_VISIT->value,
            'patient_treatment_ids' => [$treatmentId],
        ])->assertUnprocessable()
            ->assertJsonValidationErrors('patient_treatment_ids.0');

        $this->assertDatabaseCount('appointments', 0);
    }

    public function test_booking_saves_nothing_when_a_treatment_link_fails_inside_the_action(): void
    {
        [$tenant, $treatmentId] = $this->treatmentOfAnotherPatient();
        $actor = $this->actingAsTenantUser($tenant, UserRole::RECEPTIONIST);
        $patient = Patient::factory()->create();
        $doctor = User::factory()->doctor()->create();

        try {
            app(BookAppointmentAction::class)->execute([
                'patient_id' => $patient->id,
                'doctor_id' => $doctor->id,
                'scheduled_at' => $this->scheduledAtWithinClinicHours(),
                'duration_minutes' => 30,
                'appointment_type' => AppointmentType::TREATMENT_VISIT->value,
                'patient_treatment_ids' => [$treatmentId],
            ], $actor);
            $this->fail('A treatment of another patient was linked.');
        } catch (ValidationException $exception) {
            $this->assertArrayHasKey('patient_treatment_ids', $exception->errors());
        }

        $this->assertDatabaseCount('appointments', 0);
    }

    public function test_update_rejects_a_treatment_of_another_patient(): void
    {
        [$tenant, $treatmentId] = $this->treatmentOfAnotherPatient();
        $this->actingAsTenantUser($tenant, UserRole::RECEPTIONIST);
        $appointment = $this->scheduledAppointment([
            'appointment_type' => AppointmentType::TREATMENT_VISIT,
        ]);

        $this->patchJson("/api/v1/appointments/{$appointment->id}", [
            'notes' => 'changed',
            'patient_treatment_ids' => [$treatmentId],
        ])->assertUnprocessable()
            ->assertJsonValidationErrors('patient_treatment_ids.0');

        $this->assertNull($appointment->fresh()->notes);
        $this->assertDatabaseCount('treatment_sessions', 0);
    }

    /**
     * @param  array<string, mixed>  $attributes
     */
    private function scheduledAppointment(array $attributes = []): Appointment
    {
        return Appointment::factory()->create(array_merge([
            'patient_id' => Patient::factory()->create()->id,
            'doctor_id' => User::factory()->doctor()->create()->id,
            'scheduled_at' => Carbon::parse($this->scheduledAtWithinClinicHours()),
            'duration_minutes' => 30,
            'status' => AppointmentStatus::SCHEDULED,
            'notes' => null,
        ], $attributes));
    }

    /**
     * Runs $change once, right before the request takes its first doctor lock:
     * the moment another request could have committed its own change.
     */
    private function whenTheLockIsTaken(callable $change): void
    {
        $fired = false;
        DB::connection()->beforeExecuting(function (string $sql) use (&$fired, $change): void {
            if ($fired || ! str_contains($sql, 'pg_advisory_xact_lock')) {
                return;
            }
            $fired = true;
            $change();
        });
    }

    /**
     * @return callable(): list<string>
     */
    private function recordQueries(): callable
    {
        $sql = [];
        DB::listen(function (QueryExecuted $query) use (&$sql): void {
            $sql[] = strtolower($query->sql);
        });

        return function () use (&$sql): array {
            return $sql;
        };
    }

    /**
     * @param  list<string>  $queries
     */
    private function assertDoctorLockBeforeRowLock(array $queries): void
    {
        $doctorLock = null;
        $rowLock = null;
        foreach ($queries as $index => $sql) {
            if ($doctorLock === null && str_contains($sql, 'pg_advisory_xact_lock')) {
                $doctorLock = $index;
            }
            if ($rowLock === null && str_contains($sql, '"appointments"') && str_contains($sql, 'for update')) {
                $rowLock = $index;
            }
        }

        $this->assertNotNull($doctorLock, 'The doctor lock was not taken.');
        $this->assertNotNull($rowLock, 'The appointment row was not locked.');
        $this->assertLessThan($rowLock, $doctorLock, 'The row was locked before the doctor.');
    }

    /**
     * @return array{0: Tenant, 1: string}
     */
    private function treatmentOfAnotherPatient(): array
    {
        $tenant = Tenant::factory()->create();
        $this->actingAsTenantUser($tenant, UserRole::OWNER);
        $otherPatient = Patient::factory()->create();

        $templateId = $this->postJson('/api/v1/treatment-templates', [
            'name_ar' => 'علاج',
            'name_en' => 'Treatment',
            'category' => 'medical',
            'scope' => 'tooth',
            'default_price' => 250,
            'estimated_duration_minutes' => 30,
        ])->assertCreated()->json('data.id');

        $treatmentId = $this->postJson('/api/v1/patient-treatments', [
            'patient_id' => $otherPatient->id,
            'treatment_template_id' => $templateId,
            'agreed_price' => 100,
            'tooth_numbers' => ['16'],
        ])->assertCreated()->json('data.id');

        return [$tenant, (string) $treatmentId];
    }
}
