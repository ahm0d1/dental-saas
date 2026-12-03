<?php

namespace Tests\Feature\Booking;

use App\Enums\AppointmentStatus;
use App\Enums\AppointmentType;
use App\Models\Appointment;
use App\Models\AppointmentHold;
use App\Models\AuditEvent;
use App\Models\ClinicVisitType;
use App\Models\Patient;
use App\Models\Tenant;
use App\Models\User;
use App\Rules\AppointmentPatientAvailable;
use App\Support\Phone\EgyptMobile;
use App\Support\Tenancy\CurrentTenant;
use App\Support\Tenancy\TenantContext;
use Illuminate\Database\QueryException;
use Illuminate\Support\Carbon;
use Illuminate\Support\Facades\DB;
use Laravel\Sanctum\Sanctum;
use Tests\TestCase;

class BookingFoundationTest extends TestCase
{
    public function test_created_by_stays_nullable_and_end_at_is_a_synced_timestamptz(): void
    {
        $nullable = DB::selectOne("
            SELECT is_nullable, data_type
            FROM information_schema.columns
            WHERE table_name = 'appointments' AND column_name = 'created_by'
        ");
        $endAt = DB::selectOne("
            SELECT data_type
            FROM information_schema.columns
            WHERE table_name = 'appointments' AND column_name = 'end_at'
        ");

        $this->assertSame('YES', $nullable->is_nullable);
        $this->assertSame('timestamp with time zone', $endAt->data_type);

        $tenant = $this->tenant();
        $start = Carbon::parse('2026-01-15 10:00:00', 'Africa/Cairo')->utc();
        $appointment = Appointment::factory()->create([
            'created_by' => null,
            'scheduled_at' => $start,
            'duration_minutes' => 30,
        ]);
        $appointment->refresh();

        $this->assertNull($appointment->created_by);
        $this->assertTrue($appointment->end_at->equalTo($start->copy()->addMinutes(30)));
        $this->assertSame('staff', $appointment->source);

        $appointment->update(['duration_minutes' => 45]);
        $appointment->refresh();
        $this->assertTrue($appointment->end_at->equalTo($start->copy()->addMinutes(45)));

        $this->assertContains('pending_confirmation', array_column(AppointmentStatus::cases(), 'value'));
        $this->assertContains('expired', array_column(AppointmentStatus::cases(), 'value'));
        $this->assertContains('examination', array_column(AppointmentType::cases(), 'value'));
        $this->assertNotContains('examination', ClinicVisitType::KEYS);
        $this->assertSame($tenant->id, $appointment->tenant_id);
    }

    public function test_placeholder_patients_are_hidden_and_skipped_on_the_portal_path(): void
    {
        $this->tenant();
        $doctor = User::factory()->doctor()->create();
        $placeholder = new Patient;
        $placeholder->forceFill([
            'full_name' => 'Unverified online booking',
            'phone' => '01055555555',
            'is_portal_placeholder' => true,
        ]);
        $placeholder->save();

        $this->assertNull(Patient::query()->find($placeholder->id));
        $this->assertNotNull(
            Patient::withoutGlobalScope(Patient::PLACEHOLDER_SCOPE)->find($placeholder->id)
        );
        $this->assertSame('+201055555555', $placeholder->phone_e164);

        $start = Carbon::parse('2026-01-15 10:00:00', 'Africa/Cairo')->utc();
        Appointment::factory()->create([
            'patient_id' => $placeholder->id,
            'doctor_id' => $doctor->id,
            'scheduled_at' => $start,
            'duration_minutes' => 30,
        ]);

        $rule = new AppointmentPatientAvailable(
            tenantId: (string) app(CurrentTenant::class)->id(),
            patientId: $placeholder->id,
            scheduledAt: $start,
            durationMinutes: 30,
            portalPath: true,
        );
        $message = null;
        $rule->validate('patient_id', null, function (string $failure) use (&$message): void {
            $message = $failure;
        });
        $this->assertNull($message);

        $staffRule = new AppointmentPatientAvailable(
            tenantId: (string) app(CurrentTenant::class)->id(),
            patientId: $placeholder->id,
            scheduledAt: $start,
            durationMinutes: 30,
        );
        $staffMessage = null;
        $staffRule->validate('patient_id', null, function (string $failure) use (&$staffMessage): void {
            $staffMessage = $failure;
        });
        $this->assertSame(__('errors.patient_slot_taken'), $staffMessage);
    }

    public function test_two_patients_in_one_clinic_may_share_a_phone(): void
    {
        $this->tenant();
        Patient::factory()->create(['phone' => '01022222222']);
        $second = Patient::factory()->create(['phone' => '01022222222']);

        $this->assertNotNull($second->id);
        $this->assertSame(2, Patient::query()->where('phone', '01022222222')->count());
    }

    public function test_an_active_hold_blocks_staff_booking_and_the_trigger(): void
    {
        $tenant = $this->tenant();
        $owner = User::factory()->owner()->create();
        $doctor = User::factory()->doctor()->create();
        $patient = Patient::factory()->create(['phone' => '01033333333']);
        $start = Carbon::parse('2027-01-14 11:00:00', 'Africa/Cairo')->utc();

        Carbon::setTestNow(Carbon::parse('2027-01-14 09:00:00', 'Africa/Cairo')->utc());

        AppointmentHold::query()->create([
            'doctor_id' => $doctor->id,
            'starts_at' => $start,
            'ends_at' => $start->copy()->addMinutes(30),
            'kind' => 'portal_checkout',
            'session_token_hash' => hash('sha256', 'hold-token'),
            'expires_at' => $start->copy()->addHour(),
        ]);

        Sanctum::actingAs($owner);

        $this->postJson('/api/v1/appointments', [
            'patient_id' => $patient->id,
            'doctor_id' => $doctor->id,
            'scheduled_at' => $start->toIso8601String(),
            'duration_minutes' => 30,
        ])->assertUnprocessable()
            ->assertJsonValidationErrors(['doctor_id'])
            ->assertJsonPath('errors.doctor_id.0', __('errors.doctor_slot_held', [
                'time' => $start->copy()->addHour()->timezone('Africa/Cairo')->format('H:i'),
            ]));

        $other = Patient::factory()->create(['phone' => '01033333334']);
        try {
            DB::transaction(function () use ($other, $doctor, $owner, $start): void {
                Appointment::query()->create([
                    'patient_id' => $other->id,
                    'doctor_id' => $doctor->id,
                    'created_by' => $owner->id,
                    'scheduled_at' => $start,
                    'duration_minutes' => 30,
                    'status' => AppointmentStatus::SCHEDULED,
                ]);
            });
            $this->fail('The overlap trigger allowed a held slot.');
        } catch (QueryException $exception) {
            $this->assertSame('23P01', $exception->getCode());
        }

        $this->assertSame($tenant->id, $doctor->tenant_id);
        Carbon::setTestNow();
    }

    public function test_audit_events_reject_updates_and_deletes(): void
    {
        $this->tenant();
        $event = AuditEvent::query()->create([
            'actor_type' => 'system',
            'actor_id' => null,
            'event_type' => 'booking.created_public',
            'entity_type' => 'appointment',
            'entity_id' => null,
            'metadata' => ['appointment_id' => 'abc'],
        ]);

        foreach (['update', 'delete'] as $write) {
            try {
                DB::transaction(function () use ($event, $write): void {
                    if ($write === 'update') {
                        $event->update(['event_type' => 'tampered']);
                    } else {
                        $event->delete();
                    }
                });
                $this->fail($write.' was allowed.');
            } catch (QueryException $exception) {
                $this->assertStringContainsString('append-only', $exception->getMessage());
            }
        }
    }

    public function test_jobs_run_inside_an_explicit_tenant_and_restore_the_previous_one(): void
    {
        $first = $this->tenant();
        $second = Tenant::factory()->create();
        app(CurrentTenant::class)->set($first->id);

        $seen = TenantContext::run($second->id, function () use ($second): string {
            $this->assertSame($second->id, app(CurrentTenant::class)->id());

            return Patient::factory()->create(['phone' => '01044444444'])->tenant_id;
        });

        $this->assertSame($second->id, $seen);
        $this->assertSame($first->id, app(CurrentTenant::class)->id());
        $this->assertSame('+201044444444', EgyptMobile::tryNormalize('01044444444'));
        $this->assertNull(EgyptMobile::tryNormalize('555-0100'));
    }

    public function test_booking_settings_default_off_and_reject_unknown_fields(): void
    {
        $tenant = $this->tenant();
        $owner = User::factory()->owner()->create();
        $doctor = User::factory()->doctor()->create();
        Sanctum::actingAs($owner);

        $this->getJson('/api/v1/clinic/booking-settings')
            ->assertOk()
            ->assertJsonPath('data.online_booking_enabled', false)
            ->assertJsonPath('data.whatsapp_enabled', false)
            ->assertJsonPath('data.timezone', 'Africa/Cairo');

        $this->putJson('/api/v1/clinic/booking-settings', [
            'slug' => 'smile-clinic',
            'online_booking_enabled' => false,
            'price' => 10,
        ])->assertUnprocessable()->assertJsonValidationErrors(['price']);

        $this->putJson('/api/v1/clinic/booking-settings', [
            'slug' => 'smile-clinic',
            'visit_types' => [
                ['key' => 'consultation', 'duration_minutes' => 40, 'enabled_online' => false],
            ],
            'doctors' => [
                ['id' => $doctor->id, 'accepts_online_booking' => true],
            ],
        ])->assertOk()
            ->assertJsonPath('data.slug', 'smile-clinic')
            ->assertJsonPath('data.online_booking_enabled', false);

        $this->assertTrue($doctor->refresh()->accepts_online_booking);
        $this->assertNotNull($doctor->public_id);
        $this->assertNotSame($doctor->id, $doctor->public_id);

        $receptionist = User::factory()->receptionist()->create();
        Sanctum::actingAs($receptionist);
        $this->getJson('/api/v1/clinic/booking-settings')->assertForbidden();

        $this->assertSame($tenant->id, $owner->tenant_id);
    }

    private function tenant(): Tenant
    {
        $tenant = Tenant::factory()->create(['working_hours' => null]);
        app(CurrentTenant::class)->set($tenant->id);

        return $tenant;
    }
}
