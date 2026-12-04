<?php

namespace Tests\Feature\Appointments;

use App\Enums\AppointmentStatus;
use App\Enums\AppointmentType;
use App\Enums\UserRole;
use App\Models\Appointment;
use App\Models\Patient;
use App\Models\Tenant;
use App\Models\User;
use App\Services\Scheduling\BookingLifecycleService;
use Illuminate\Support\Carbon;
use Illuminate\Support\Facades\DB;
use Tests\TestCase;

/**
 * List endpoints must cost the same number of queries for 1 row as for 3.
 */
class AppointmentQueryCountTest extends TestCase
{
    public function test_the_appointments_list_does_not_query_per_treatment(): void
    {
        $tenant = Tenant::factory()->create();
        $doctor = $this->bookTreatmentVisits($tenant, 1);
        $one = $this->countQueries(fn () => $this->getJson('/api/v1/appointments?per_page=50')->assertOk());

        $this->bookTreatmentVisits($tenant, 2, $doctor);
        $three = $this->countQueries(fn () => $this->getJson('/api/v1/appointments?per_page=50')
            ->assertOk()
            ->assertJsonCount(3, 'data.items'));

        $this->assertSame($one, $three, "1 appointment ran {$one} queries, 3 ran {$three}.");
    }

    public function test_the_booking_requests_list_does_not_query_per_request(): void
    {
        $tenant = Tenant::factory()->create(['working_hours' => null]);
        $owner = $this->actingAsTenantUser($tenant, UserRole::OWNER);
        $doctor = User::factory()->doctor()->create();
        Carbon::setTestNow(Carbon::parse('2027-01-20 08:00:00', 'Africa/Cairo')->utc());

        $book = function (int $hour, string $phone) use ($tenant, $doctor): void {
            app(BookingLifecycleService::class)->createPending(
                (string) $tenant->id,
                $doctor->id,
                Carbon::parse(sprintf('2027-01-20 %02d:00:00', $hour), 'Africa/Cairo')->utc(),
                30,
                'Sara Ali',
                $phone,
                true,
            );
        };

        $book(10, '01012345671');
        $this->actingAs($owner);
        $one = $this->countQueries(fn () => $this->getJson('/api/v1/booking-requests')->assertOk());

        $book(12, '01012345672');
        $book(14, '01012345673');
        $three = $this->countQueries(fn () => $this->getJson('/api/v1/booking-requests')
            ->assertOk()
            ->assertJsonCount(3, 'data.pending')
            ->assertJsonPath('data.pending.0.phone_requests_today', 1));

        $this->assertSame($one, $three, "1 request ran {$one} queries, 3 ran {$three}.");
        Carbon::setTestNow();
    }

    public function test_requests_on_the_same_day_from_one_phone_are_counted_together(): void
    {
        $tenant = Tenant::factory()->create(['working_hours' => null]);
        $owner = $this->actingAsTenantUser($tenant, UserRole::OWNER);
        $doctor = User::factory()->doctor()->create();
        $patient = Patient::factory()->create(['phone' => '01012345678']);
        Carbon::setTestNow(Carbon::parse('2027-01-20 08:00:00', 'Africa/Cairo')->utc());

        app(BookingLifecycleService::class)->createPending(
            (string) $tenant->id,
            $doctor->id,
            Carbon::parse('2027-01-20 10:00:00', 'Africa/Cairo')->utc(),
            30,
            'Sara Ali',
            '01012345678',
            true,
        );

        // Same phone through a real patient: counted on the same day, not on another day.
        Appointment::factory()->create([
            'patient_id' => $patient->id,
            'doctor_id' => $doctor->id,
            'scheduled_at' => Carbon::parse('2027-01-20 15:00:00', 'Africa/Cairo')->utc(),
            'duration_minutes' => 30,
            'status' => AppointmentStatus::SCHEDULED,
        ]);
        Appointment::factory()->create([
            'patient_id' => $patient->id,
            'doctor_id' => $doctor->id,
            'scheduled_at' => Carbon::parse('2027-01-21 15:00:00', 'Africa/Cairo')->utc(),
            'duration_minutes' => 30,
            'status' => AppointmentStatus::SCHEDULED,
        ]);

        $this->actingAs($owner);
        $this->getJson('/api/v1/booking-requests')
            ->assertOk()
            ->assertJsonCount(1, 'data.pending')
            ->assertJsonPath('data.pending.0.phone_requests_today', 2);

        Carbon::setTestNow();
    }

    /**
     * Books $count treatment visits, each linked to a per-tooth treatment, for new patients.
     */
    private function bookTreatmentVisits(Tenant $tenant, int $count, ?User $doctor = null): User
    {
        $this->actingAsTenantUser($tenant, UserRole::OWNER);
        $doctor ??= User::factory()->doctor()->create();

        $templateId = $this->postJson('/api/v1/treatment-templates', [
            'name_ar' => 'حشو '.uniqid(),
            'name_en' => 'Filling '.uniqid(),
            'category' => 'medical',
            'scope' => 'tooth',
            'default_price' => 250,
            'estimated_duration_minutes' => 30,
        ])->assertCreated()->json('data.id');

        static $slot = 0;
        for ($i = 0; $i < $count; $i++) {
            $slot++;
            $patient = Patient::factory()->create();
            $treatmentId = $this->postJson('/api/v1/patient-treatments', [
                'patient_id' => $patient->id,
                'treatment_template_id' => $templateId,
                'agreed_price' => 100,
                'tooth_numbers' => ['16', '17'],
            ])->assertCreated()->json('data.id');

            $this->postJson('/api/v1/appointments', [
                'patient_id' => $patient->id,
                'doctor_id' => $doctor->id,
                'scheduled_at' => $this->scheduledAtWithinClinicHours($slot),
                'duration_minutes' => 30,
                'appointment_type' => AppointmentType::TREATMENT_VISIT->value,
                'patient_treatment_ids' => [$treatmentId],
            ])->assertCreated();
        }

        return $doctor;
    }

    private function countQueries(callable $request): int
    {
        DB::flushQueryLog();
        DB::enableQueryLog();
        $request();
        $count = count(DB::getQueryLog());
        DB::disableQueryLog();

        return $count;
    }
}
