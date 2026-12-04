<?php

namespace Tests\Feature\Booking;

use App\Enums\AppointmentStatus;
use App\Models\Appointment;
use App\Models\AppointmentHold;
use App\Models\Patient;
use App\Models\RescheduleRequest;
use App\Models\Tenant;
use App\Models\User;
use App\Services\Scheduling\BookingLifecycleService;
use App\Services\Scheduling\WorkingMinutes;
use App\Support\Tenancy\CurrentTenant;
use Illuminate\Support\Carbon;
use Illuminate\Support\Facades\DB;
use Illuminate\Validation\ValidationException;
use Laravel\Sanctum\Sanctum;
use Tests\TestCase;

class BookingLifecycleTest extends TestCase
{
    public function test_working_minutes_skip_a_closed_friday(): void
    {
        $schedule = [];
        foreach (['saturday', 'sunday', 'monday', 'tuesday', 'wednesday', 'thursday', 'friday'] as $day) {
            $schedule[$day] = [
                'is_open' => $day !== 'friday',
                'open' => '09:00',
                'close' => '21:00',
            ];
        }

        $start = Carbon::parse('2027-01-14 20:00:00', 'Africa/Cairo')->utc();
        $end = (new WorkingMinutes)->add($start, 90, $schedule, 'Africa/Cairo');

        $this->assertTrue($end->equalTo(Carbon::parse('2027-01-16 09:30:00', 'Africa/Cairo')->utc()));

        $closure = (new WorkingMinutes)->add(
            Carbon::parse('2027-01-14 20:50:00', 'Africa/Cairo')->utc(),
            20,
            $schedule,
            'Africa/Cairo',
            [['starts_on' => '2027-01-16', 'ends_on' => '2027-01-16']],
        );
        $this->assertTrue($closure->equalTo(Carbon::parse('2027-01-17 09:10:00', 'Africa/Cairo')->utc()));

        $withBreak = $schedule;
        $broken = (new WorkingMinutes)->add(
            Carbon::parse('2027-01-14 10:00:00', 'Africa/Cairo')->utc(),
            20,
            $withBreak,
            'Africa/Cairo',
            [],
            [['weekday' => 'thursday', 'start' => '10:15', 'end' => '10:30']],
        );
        $this->assertTrue($broken->equalTo(Carbon::parse('2027-01-14 10:35:00', 'Africa/Cairo')->utc()));
    }

    public function test_pending_expiry_is_capped_at_the_slot_start(): void
    {
        [, $doctor] = $this->clinic();
        $start = Carbon::parse('2027-01-20 09:10:00', 'Africa/Cairo')->utc();
        Carbon::setTestNow(Carbon::parse('2027-01-20 09:00:00', 'Africa/Cairo')->utc());

        $created = app(BookingLifecycleService::class)->createPending(
            (string) $doctor->tenant_id,
            $doctor->id,
            $start,
            30,
            'Sara Ali',
            '01012345678',
            true,
        );

        $this->assertTrue($created['appointment']->pending_expires_at->equalTo($start));
        Carbon::setTestNow();
    }

    public function test_a_later_slot_expires_24_hours_after_the_booking(): void
    {
        [, $doctor] = $this->clinic();
        $bookedAt = Carbon::parse('2027-01-20 09:00:00', 'Africa/Cairo')->utc();
        $start = Carbon::parse('2027-01-25 11:00:00', 'Africa/Cairo')->utc();
        Carbon::setTestNow($bookedAt);

        $created = app(BookingLifecycleService::class)->createPending(
            (string) $doctor->tenant_id,
            $doctor->id,
            $start,
            30,
            'Sara Ali',
            '01012345678',
            true,
        );

        $this->assertTrue($created['appointment']->pending_expires_at->equalTo($bookedAt->copy()->addHours(24)));
        Carbon::setTestNow();
    }

    public function test_staff_confirm_links_or_creates_a_patient_and_a_second_confirm_loses(): void
    {
        [$owner, $doctor] = $this->clinic();
        $start = Carbon::parse('2027-01-20 11:00:00', 'Africa/Cairo')->utc();
        Carbon::setTestNow(Carbon::parse('2027-01-20 09:00:00', 'Africa/Cairo')->utc());

        $created = app(BookingLifecycleService::class)->createPending(
            (string) $owner->tenant_id,
            $doctor->id,
            $start,
            30,
            'Sara Ali',
            '01012345678',
            true,
        );

        Sanctum::actingAs($owner);
        $this->postJson('/api/v1/booking-requests/'.$created['appointment']->id.'/confirm', [
            'create_new' => true,
            'appointment_type' => 'consultation',
        ])->assertOk()
            ->assertJsonPath('data.status', 'scheduled');

        $this->assertSame(1, Patient::query()->where('full_name', 'Sara Ali')->count());
        $this->postJson('/api/v1/booking-requests/'.$created['appointment']->id.'/confirm', [
            'create_new' => true,
            'appointment_type' => 'consultation',
        ])->assertUnprocessable();

        Carbon::setTestNow();
    }

    public function test_confirm_copies_the_portal_address_and_birth_date(): void
    {
        [$owner, $doctor] = $this->clinic();
        $existing = Patient::factory()->create([
            'full_name' => 'Nour Ali',
            'phone' => '01012345670',
            'address' => null,
            'date_of_birth' => null,
        ]);
        Carbon::setTestNow(Carbon::parse('2027-01-20 09:00:00', 'Africa/Cairo')->utc());
        $service = app(BookingLifecycleService::class);

        $new = $service->createPending(
            (string) $owner->tenant_id, $doctor->id, Carbon::parse('2027-01-20 11:00:00', 'Africa/Cairo')->utc(), 30,
            'Sara Ali', '01012345678', true, null, null, null, null, null, '12 Nile Street', '1997-01-20',
        );
        $linked = $service->createPending(
            (string) $owner->tenant_id, $doctor->id, Carbon::parse('2027-01-20 12:00:00', 'Africa/Cairo')->utc(), 30,
            'Nour Ali', '01012345670', true, null, null, null, null, null, '5 Tahrir Square', '1990-01-20',
        );

        Sanctum::actingAs($owner);
        $this->postJson('/api/v1/booking-requests/'.$new['appointment']->id.'/confirm', [
            'create_new' => true,
            'appointment_type' => 'consultation',
        ])->assertOk();
        $this->postJson('/api/v1/booking-requests/'.$linked['appointment']->id.'/confirm', [
            'patient_id' => $existing->id,
            'appointment_type' => 'consultation',
        ])->assertOk();

        $created = Patient::query()->where('full_name', 'Sara Ali')->firstOrFail();
        $this->assertSame('12 Nile Street', $created->address);
        $this->assertSame('1997-01-20', $created->date_of_birth?->toDateString());

        $existing->refresh();
        $this->assertSame('5 Tahrir Square', $existing->address);
        $this->assertSame('1990-01-20', $existing->date_of_birth?->toDateString());

        Carbon::setTestNow();
    }

    public function test_confirm_asks_when_several_patients_share_the_phone(): void
    {
        [$owner, $doctor] = $this->clinic();
        Patient::factory()->create(['full_name' => 'Sara Ali', 'phone' => '01012345678']);
        $other = Patient::factory()->create(['full_name' => 'Nour Ali', 'phone' => '01012345678']);
        $start = Carbon::parse('2027-01-21 11:00:00', 'Africa/Cairo')->utc();
        Carbon::setTestNow(Carbon::parse('2027-01-21 09:00:00', 'Africa/Cairo')->utc());
        $created = app(BookingLifecycleService::class)->createPending(
            (string) $owner->tenant_id,
            $doctor->id,
            $start,
            30,
            'Hana Ali',
            '01012345678',
            true,
        );

        Sanctum::actingAs($owner);
        $this->postJson('/api/v1/booking-requests/'.$created['appointment']->id.'/confirm', [
            'appointment_type' => 'follow_up',
        ])
            ->assertStatus(409)
            ->assertJsonPath('status', 'chooser');

        $this->postJson('/api/v1/booking-requests/'.$created['appointment']->id.'/confirm', [
            'patient_id' => $other->id,
            'appointment_type' => 'follow_up',
        ])->assertOk()
            ->assertJsonPath('data.patient_id', $other->id);

        Carbon::setTestNow();
    }

    public function test_pending_expiry_is_idempotent_and_blocks_confirm(): void
    {
        [$owner, $doctor] = $this->clinic();
        $start = Carbon::parse('2027-01-22 11:00:00', 'Africa/Cairo')->utc();
        Carbon::setTestNow(Carbon::parse('2027-01-22 09:00:00', 'Africa/Cairo')->utc());
        $created = app(BookingLifecycleService::class)->createPending(
            (string) $owner->tenant_id,
            $doctor->id,
            $start,
            30,
            'Sara Ali',
            '01012345678',
            true,
        );
        $created['appointment']->update(['pending_expires_at' => now()->subMinute()]);

        $this->artisan('bookings:expire-pending')->assertSuccessful();
        $this->artisan('bookings:expire-pending')->assertSuccessful();

        $created['appointment']->refresh();
        $this->assertSame(AppointmentStatus::EXPIRED, $created['appointment']->status);

        Sanctum::actingAs($owner);
        $this->postJson('/api/v1/booking-requests/'.$created['appointment']->id.'/confirm', [
            'create_new' => true,
            'appointment_type' => 'consultation',
        ])->assertUnprocessable();

        Carbon::setTestNow();
    }

    public function test_patient_cancel_respects_the_twelve_hour_boundary(): void
    {
        [$owner] = $this->clinic();
        $start = Carbon::parse('2027-01-23 12:00:00', 'Africa/Cairo')->utc();
        $appointment = Appointment::factory()->create([
            'doctor_id' => User::factory()->doctor()->create()->id,
            'scheduled_at' => $start,
            'duration_minutes' => 30,
            'status' => AppointmentStatus::SCHEDULED,
        ]);
        $service = app(BookingLifecycleService::class);

        Carbon::setTestNow($start->copy()->subHours(12)->subMinute());
        $service->cancel($appointment->refresh(), null, 'patient');
        $this->assertSame(AppointmentStatus::CANCELLED, $appointment->refresh()->status);

        $again = Appointment::factory()->create([
            'doctor_id' => User::factory()->doctor()->create()->id,
            'scheduled_at' => $start->copy()->addDay(),
            'duration_minutes' => 30,
            'status' => AppointmentStatus::SCHEDULED,
        ]);
        Carbon::setTestNow($again->scheduled_at->copy()->subHours(12));
        $service->cancel($again, null, 'patient');
        $this->assertSame(AppointmentStatus::CANCELLED, $again->refresh()->status);

        $late = Appointment::factory()->create([
            'doctor_id' => User::factory()->doctor()->create()->id,
            'scheduled_at' => $start->copy()->addDays(2),
            'duration_minutes' => 30,
            'status' => AppointmentStatus::SCHEDULED,
        ]);
        Carbon::setTestNow($late->scheduled_at->copy()->subHours(12)->addMinute());
        try {
            $service->cancel($late, null, 'patient');
            $this->fail('A late patient cancel was accepted.');
        } catch (ValidationException) {
            $this->assertSame(AppointmentStatus::SCHEDULED, $late->refresh()->status);
        }

        Sanctum::actingAs($owner);
        $this->postJson('/api/v1/booking-requests/'.$late->id.'/cancel', ['reason' => 'clinic'])
            ->assertOk()
            ->assertJsonPath('data.status', 'cancelled');

        Carbon::setTestNow();
    }

    public function test_reschedule_approval_moves_the_same_appointment(): void
    {
        [$owner, $doctor] = $this->clinic();
        $start = Carbon::parse('2027-01-25 11:00:00', 'Africa/Cairo')->utc();
        $next = Carbon::parse('2027-01-25 15:00:00', 'Africa/Cairo')->utc();
        Carbon::setTestNow(Carbon::parse('2027-01-20 09:00:00', 'Africa/Cairo')->utc());
        $patient = Patient::factory()->create(['phone' => '01012345679']);
        $appointment = Appointment::factory()->create([
            'patient_id' => $patient->id,
            'doctor_id' => $doctor->id,
            'scheduled_at' => $start,
            'duration_minutes' => 30,
            'status' => AppointmentStatus::SCHEDULED,
        ]);

        $request = app(BookingLifecycleService::class)->requestReschedule($appointment, $doctor->id, $next, 30);
        Sanctum::actingAs($owner);
        $this->postJson('/api/v1/reschedule-requests/'.$request->id.'/approve')
            ->assertOk()
            ->assertJsonPath('data.id', $appointment->id);

        $appointment->refresh();
        $this->assertTrue($appointment->scheduled_at->equalTo($next));
        $this->assertSame(AppointmentStatus::SCHEDULED, $appointment->status);
        Carbon::setTestNow();
    }

    public function test_a_request_left_open_on_a_closed_visit_is_refused_closed_and_its_slot_freed(): void
    {
        [$owner, $doctor, $appointment, $request, $start] = $this->pendingReschedule();
        // A request opened before this fix and never closed when staff marked a no-show.
        DB::table('appointments')->where('id', $appointment->id)->update(['status' => AppointmentStatus::NO_SHOW->value]);

        Sanctum::actingAs($owner);
        $this->postJson('/api/v1/reschedule-requests/'.$request->id.'/approve')->assertUnprocessable();

        $appointment->refresh();
        $this->assertTrue($appointment->scheduled_at->equalTo($start));
        $this->assertSame(0, (int) $appointment->reschedule_count);
        $this->assertSame('cancelled', $request->refresh()->status);
        $this->assertNotNull(AppointmentHold::query()->findOrFail($request->hold_id)->released_at);
        Carbon::setTestNow();
    }

    public function test_approving_an_expired_request_keeps_it_expired(): void
    {
        [$owner, , $appointment, $request, $start] = $this->pendingReschedule();
        Carbon::setTestNow($request->expires_at->copy()->addMinute());

        Sanctum::actingAs($owner);
        $this->postJson('/api/v1/reschedule-requests/'.$request->id.'/approve')->assertUnprocessable();

        $this->assertSame('expired', $request->refresh()->status);
        $this->assertSame($owner->id, $request->decided_by);
        $this->assertNotNull(AppointmentHold::query()->findOrFail($request->hold_id)->released_at);
        $this->assertTrue($appointment->refresh()->scheduled_at->equalTo($start));
        Carbon::setTestNow();
    }

    public function test_status_changes_close_a_pending_request_and_free_its_slot(): void
    {
        foreach ([AppointmentStatus::CHECKED_IN, AppointmentStatus::NO_SHOW, AppointmentStatus::CANCELLED] as $status) {
            [$owner, , $appointment, $request] = $this->pendingReschedule();
            Sanctum::actingAs($owner);

            $this->patchJson('/api/v1/appointments/'.$appointment->id.'/status', ['status' => $status->value])->assertOk();

            $this->assertSame('cancelled', $request->refresh()->status, $status->value);
            $this->assertSame($owner->id, $request->decided_by);
            $this->assertNotNull(AppointmentHold::query()->findOrFail($request->hold_id)->released_at, $status->value);
            $this->postJson('/api/v1/reschedule-requests/'.$request->id.'/approve')->assertUnprocessable();
            Carbon::setTestNow();
        }
    }

    public function test_staff_moving_the_visit_closes_the_patient_request(): void
    {
        [$owner, , $appointment, $request, $start] = $this->pendingReschedule();
        Sanctum::actingAs($owner);
        $moved = $start->copy()->addHour();

        $this->patchJson('/api/v1/appointments/'.$appointment->id, ['scheduled_at' => $moved->toIso8601String()])->assertOk();

        $this->assertSame('cancelled', $request->refresh()->status);
        $this->assertNotNull(AppointmentHold::query()->findOrFail($request->hold_id)->released_at);
        $this->assertTrue($appointment->refresh()->scheduled_at->equalTo($moved));
        Carbon::setTestNow();
    }

    public function test_deleting_the_visit_frees_the_requested_slot(): void
    {
        [$owner, , $appointment, $request] = $this->pendingReschedule();
        Sanctum::actingAs($owner);

        $this->deleteJson('/api/v1/appointments/'.$appointment->id)->assertOk();

        $this->assertNull(RescheduleRequest::query()->find($request->id));
        $this->assertNotNull(AppointmentHold::query()->findOrFail($request->hold_id)->released_at);
        Carbon::setTestNow();
    }

    public function test_a_request_on_a_visit_cancelled_meanwhile_is_refused(): void
    {
        [, $doctor] = $this->clinic();
        Carbon::setTestNow(Carbon::parse('2027-01-20 09:00:00', 'Africa/Cairo')->utc());
        $appointment = Appointment::factory()->create([
            'patient_id' => Patient::factory()->create(['phone' => '01012345670'])->id,
            'doctor_id' => $doctor->id,
            'scheduled_at' => Carbon::parse('2027-01-25 11:00:00', 'Africa/Cairo')->utc(),
            'duration_minutes' => 30,
            'status' => AppointmentStatus::SCHEDULED,
        ]);
        $stale = $appointment->replicate();
        $stale->id = $appointment->id;
        $stale->exists = true;
        DB::table('appointments')->where('id', $appointment->id)->update(['status' => AppointmentStatus::CANCELLED->value]);

        try {
            app(BookingLifecycleService::class)->requestReschedule($stale, $doctor->id, Carbon::parse('2027-01-25 15:00:00', 'Africa/Cairo')->utc(), 30);
            $this->fail('A request was opened on a cancelled visit.');
        } catch (ValidationException) {
            $this->assertSame(0, RescheduleRequest::query()->where('appointment_id', $appointment->id)->count());
            $this->assertSame(0, AppointmentHold::query()->where('appointment_id', $appointment->id)->count());
        }
        Carbon::setTestNow();
    }

    public function test_another_clinic_cannot_confirm_the_booking(): void
    {
        [, $doctor] = $this->clinic();
        $start = Carbon::parse('2027-01-26 11:00:00', 'Africa/Cairo')->utc();
        Carbon::setTestNow(Carbon::parse('2027-01-26 09:00:00', 'Africa/Cairo')->utc());
        $created = app(BookingLifecycleService::class)->createPending(
            (string) $doctor->tenant_id,
            $doctor->id,
            $start,
            30,
            'Sara Ali',
            '01012345678',
            true,
        );

        $other = Tenant::factory()->create();
        app(CurrentTenant::class)->set($other->id);
        $intruder = User::factory()->owner()->create();
        Sanctum::actingAs($intruder);

        $this->postJson('/api/v1/booking-requests/'.$created['appointment']->id.'/confirm', [
            'create_new' => true,
            'appointment_type' => 'consultation',
        ])->assertNotFound();

        Carbon::setTestNow();
    }

    public function test_two_pending_bookings_cannot_take_the_same_slot(): void
    {
        [, $doctor] = $this->clinic();
        $start = Carbon::parse('2027-01-27 11:00:00', 'Africa/Cairo')->utc();
        Carbon::setTestNow(Carbon::parse('2027-01-27 09:00:00', 'Africa/Cairo')->utc());
        $service = app(BookingLifecycleService::class);
        $service->createPending((string) $doctor->tenant_id, $doctor->id, $start, 30, 'Sara Ali', '01012345678', true);

        try {
            $service->createPending((string) $doctor->tenant_id, $doctor->id, $start, 30, 'Nour Ali', '01012345670', true);
            $this->fail('A second pending booking took the same slot.');
        } catch (ValidationException) {
            $this->assertSame(1, Appointment::query()->where('status', AppointmentStatus::PENDING_CONFIRMATION)->count());
        }

        Carbon::setTestNow();
    }

    /**
     * @return array{0: User, 1: User}
     */
    /**
     * @return array{User, User, Appointment, RescheduleRequest, Carbon}
     */
    private function pendingReschedule(): array
    {
        [$owner, $doctor] = $this->clinic();
        $start = Carbon::parse('2027-01-25 11:00:00', 'Africa/Cairo')->utc();
        Carbon::setTestNow(Carbon::parse('2027-01-20 09:00:00', 'Africa/Cairo')->utc());
        $appointment = Appointment::factory()->create([
            'patient_id' => Patient::factory()->create(['phone' => '01012345671'])->id,
            'doctor_id' => $doctor->id,
            'scheduled_at' => $start,
            'duration_minutes' => 30,
            'status' => AppointmentStatus::SCHEDULED,
        ]);
        $request = app(BookingLifecycleService::class)->requestReschedule(
            $appointment,
            $doctor->id,
            Carbon::parse('2027-01-25 15:00:00', 'Africa/Cairo')->utc(),
            30,
        );

        return [$owner, $doctor, $appointment, $request, $start];
    }

    private function clinic(): array
    {
        $tenant = Tenant::factory()->create(['working_hours' => null]);
        app(CurrentTenant::class)->set($tenant->id);

        return [
            User::factory()->owner()->create(),
            User::factory()->doctor()->create(),
        ];
    }
}
