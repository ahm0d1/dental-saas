<?php

namespace Tests\Feature\Booking;

use App\Enums\AppointmentStatus;
use App\Enums\AppointmentType;
use App\Models\Appointment;
use App\Models\ClinicBookingSetting;
use App\Models\ClinicVisitType;
use App\Models\Tenant;
use App\Models\User;
use App\Models\WhatsappMessage;
use App\Services\Scheduling\BookingLifecycleService;
use App\Services\Scheduling\TurnstileVerifier;
use App\Services\Whatsapp\WhatsappBookingNotifier;
use App\Support\Tenancy\CurrentTenant;
use Illuminate\Cookie\Middleware\EncryptCookies;
use Illuminate\Support\Carbon;
use Laravel\Sanctum\Sanctum;
use Tests\TestCase;

class OnlineSlotAndGraceCancelTest extends TestCase
{
    protected function setUp(): void
    {
        parent::setUp();
        config([
            'services.turnstile.secret' => TurnstileVerifier::PASS_SECRET,
            'services.turnstile.site_key' => '1x00000000000000000000AA',
        ]);
        $this->withoutMiddleware(EncryptCookies::class);
        Carbon::setTestNow(Carbon::parse('2027-03-02 09:00:00', 'Africa/Cairo')->utc());
    }

    protected function tearDown(): void
    {
        Carbon::setTestNow();
        parent::tearDown();
    }

    public function test_public_profile_and_booking_do_not_use_a_visit_type_service_or_price(): void
    {
        [$owner, $doctor] = $this->clinic('harbor', 45);
        ClinicVisitType::query()->create([
            'key' => 'consultation',
            'duration_minutes' => 15,
            'enabled_online' => true,
        ]);

        $profile = $this->getJson('/api/public/clinics/harbor')->assertOk()->json('data');
        $this->assertSame(45, $profile['slot_minutes']);
        $this->assertArrayNotHasKey('visit_types', $profile);
        $this->assertArrayNotHasKey('service', $profile);
        $this->assertArrayNotHasKey('price', $profile);
        $this->assertArrayNotHasKey('fee', $profile);

        $booked = $this->book('harbor', $doctor);
        $appointment = Appointment::query()->findOrFail($booked['appointment_id']);
        $this->assertNull($appointment->appointment_type);
        $this->assertNull($appointment->visit_type_key);
        $this->assertNull($appointment->service_id);
        $this->assertNull($appointment->fee);
        $this->assertSame(45, (int) $appointment->duration_minutes);
        $this->assertSame('portal', $appointment->source);

        Sanctum::actingAs($owner);
        $this->postJson('/api/v1/booking-requests/'.$appointment->id.'/confirm', [
            'create_new' => true,
        ])->assertUnprocessable()
            ->assertJsonValidationErrors('appointment_type');
        $this->assertSame(AppointmentStatus::PENDING_CONFIRMATION, $appointment->refresh()->status);

        $this->postJson('/api/v1/booking-requests/'.$appointment->id.'/confirm', [
            'create_new' => true,
            'appointment_type' => 'not-a-type',
        ])->assertUnprocessable();
        $this->assertSame(AppointmentStatus::PENDING_CONFIRMATION, $appointment->refresh()->status);

        $this->postJson('/api/v1/booking-requests/'.$appointment->id.'/confirm', [
            'create_new' => true,
            'appointment_type' => AppointmentType::FOLLOW_UP->value,
        ])->assertOk()
            ->assertJsonPath('data.appointment_type', 'follow_up')
            ->assertJsonPath('data.status', 'scheduled')
            ->assertJsonPath('data.service_id', null);

        $appointment->refresh();
        $this->assertSame(AppointmentType::FOLLOW_UP, $appointment->appointment_type);
        $this->assertSame(45, (int) $appointment->duration_minutes);
        $this->assertNull($appointment->service_id);
        $this->assertNull($appointment->fee);
    }

    public function test_each_clinic_uses_its_own_online_slot_length(): void
    {
        [, $firstDoctor] = $this->clinic('harbor', 45);
        $first = $this->hold('harbor', $firstDoctor);
        $this->assertSame(45, $first['duration_minutes']);

        [, $secondDoctor] = $this->clinic('north', 20);
        $second = $this->hold('north', $secondDoctor);
        $this->assertSame(20, $second['duration_minutes']);
    }

    public function test_a_patient_can_cancel_during_the_five_minute_grace_and_the_slot_reopens(): void
    {
        [, $doctor] = $this->clinic('harbor', 30);
        $booked = $this->book('harbor', $doctor);
        $start = $booked['start_at'];

        Carbon::setTestNow(now()->addMinutes(4));
        $this->postJson('/api/public/manage/'.$booked['manage_token'].'/cancel')
            ->assertOk()
            ->assertJsonPath('data.status', 'cancelled')
            ->assertJsonPath('data.can_cancel', false);

        $again = $this->postJson('/api/public/manage/'.$booked['manage_token'].'/cancel')
            ->assertOk()
            ->assertJsonPath('data.status', 'cancelled');
        $this->assertSame($booked['appointment_id'], Appointment::query()->where('status', AppointmentStatus::CANCELLED)->value('id'));
        $this->assertSame(1, Appointment::query()->where('source', 'portal')->count());
        $this->assertNotEmpty($again->json('data.status'));

        $open = collect($this->getJson('/api/public/clinics/harbor/availability?from=2027-03-02&to=2027-03-02')->json('data.slots'))
            ->pluck('start_at');
        $this->assertTrue($open->contains($start));
    }

    public function test_a_patient_cannot_cancel_a_pending_booking_after_five_minutes(): void
    {
        [, $doctor] = $this->clinic('harbor', 30);
        $booked = $this->book('harbor', $doctor);

        Carbon::setTestNow(now()->addMinutes(5));
        $this->postJson('/api/public/manage/'.$booked['manage_token'].'/cancel')
            ->assertUnprocessable();

        $appointment = Appointment::query()->findOrFail($booked['appointment_id']);
        $this->assertSame(AppointmentStatus::PENDING_CONFIRMATION, $appointment->status);

        $open = collect($this->getJson('/api/public/clinics/harbor/availability?from=2027-03-02&to=2027-03-02')->json('data.slots'))
            ->pluck('start_at');
        $this->assertFalse($open->contains($booked['start_at']));
    }

    public function test_confirm_and_cancel_cannot_both_leave_a_pending_booking(): void
    {
        [$owner, $doctor] = $this->clinic('harbor', 30);
        $cancelled = $this->book('harbor', $doctor, '01011111111', 'Mona Ali');
        $this->postJson('/api/public/manage/'.$cancelled['manage_token'].'/cancel')->assertOk();

        Sanctum::actingAs($owner);
        $this->postJson('/api/v1/booking-requests/'.$cancelled['appointment_id'].'/confirm', [
            'create_new' => true,
            'appointment_type' => 'consultation',
        ])->assertUnprocessable();
        $this->assertSame(AppointmentStatus::CANCELLED, Appointment::query()->findOrFail($cancelled['appointment_id'])->status);

        $confirmed = $this->book('harbor', $doctor, '01022222222', 'Nour Ali');
        $this->postJson('/api/v1/booking-requests/'.$confirmed['appointment_id'].'/confirm', [
            'create_new' => true,
            'appointment_type' => 'consultation',
        ])->assertOk();

        $this->postJson('/api/public/manage/'.$confirmed['manage_token'].'/cancel')->assertUnprocessable();
        $row = Appointment::query()->findOrFail($confirmed['appointment_id']);
        $this->assertSame(AppointmentStatus::SCHEDULED, $row->status);
        $this->assertNotNull($row->confirmed_at);
        $this->assertSame(1, Appointment::query()->whereKey($confirmed['appointment_id'])->count());
    }

    public function test_a_staff_appointment_is_not_limited_by_the_online_grace_window(): void
    {
        [$owner, $doctor] = $this->clinic('harbor', 30);
        $start = Carbon::parse('2027-03-04 11:00:00', 'Africa/Cairo')->utc();
        $appointment = Appointment::factory()->create([
            'doctor_id' => $doctor->id,
            'scheduled_at' => $start,
            'duration_minutes' => 40,
            'status' => AppointmentStatus::SCHEDULED,
            'source' => 'staff',
            'appointment_type' => AppointmentType::TREATMENT_VISIT,
            'created_at' => now()->subMinutes(10),
        ]);

        $this->postJson('/api/public/manage/not-a-booking-token/cancel')->assertNotFound();
        $this->assertSame(AppointmentStatus::SCHEDULED, $appointment->refresh()->status);
        $this->assertSame(40, (int) $appointment->duration_minutes);

        app(BookingLifecycleService::class)->cancel($appointment, null, 'patient');
        $this->assertSame(AppointmentStatus::CANCELLED, $appointment->refresh()->status);

        Sanctum::actingAs($owner);
        $manual = Appointment::factory()->create([
            'doctor_id' => $doctor->id,
            'scheduled_at' => $start->copy()->addDay(),
            'duration_minutes' => 40,
            'status' => AppointmentStatus::SCHEDULED,
            'source' => 'staff',
            'appointment_type' => AppointmentType::CONSULTATION,
        ]);
        $this->postJson('/api/v1/booking-requests/'.$manual->id.'/confirm', [
            'create_new' => true,
            'appointment_type' => 'follow_up',
        ])->assertUnprocessable();
        $this->assertSame(AppointmentStatus::SCHEDULED, $manual->refresh()->status);
        $this->assertSame(AppointmentType::CONSULTATION, $manual->appointment_type);
    }

    public function test_a_grace_cancellation_does_not_queue_whatsapp_confirmation_or_reminders(): void
    {
        [, $doctor] = $this->clinic('harbor', 30);
        $booked = $this->book('harbor', $doctor);
        $this->postJson('/api/public/manage/'.$booked['manage_token'].'/cancel')->assertOk();

        app(WhatsappBookingNotifier::class)->onConfirmed($booked['appointment_id']);
        $this->artisan('whatsapp:dispatch-due')->assertSuccessful();

        $this->assertSame(0, WhatsappMessage::query()->where('appointment_id', $booked['appointment_id'])->count());
        $this->assertSame(AppointmentStatus::CANCELLED, Appointment::query()->findOrFail($booked['appointment_id'])->status);
    }

    /**
     * @return array{0: User, 1: User}
     */
    private function clinic(string $slug, int $slotMinutes): array
    {
        $tenant = Tenant::factory()->create(['working_hours' => null]);
        app(CurrentTenant::class)->set($tenant->id);
        $owner = User::factory()->owner()->create();
        $doctor = User::factory()->doctor()->create([
            'accepts_online_booking' => true,
            'name' => 'Dr '.$slug,
        ]);
        ClinicBookingSetting::query()->create([
            'slug' => $slug,
            'online_booking_enabled' => true,
            'public_name' => $slug,
            'timezone' => 'Africa/Cairo',
            'min_notice_minutes' => 60,
            'max_horizon_days' => 60,
            'temp_hold_minutes' => 5,
            'online_slot_minutes' => $slotMinutes,
        ]);

        return [$owner, $doctor];
    }

    /**
     * @return array{appointment_id: string, manage_token: string, start_at: string}
     */
    private function book(string $slug, User $doctor, string $phone = '01012345678', string $name = 'Sara Ali'): array
    {
        $held = $this->hold($slug, $doctor);
        $this->withCredentials()->withUnencryptedCookie('portal_session', $held['session']);
        Carbon::setTestNow(now()->addSeconds(4));
        $booked = $this->postJson('/api/public/clinics/'.$slug.'/bookings', [
            'hold_token' => $held['token'],
            'patient_name' => $name,
            'phone' => $phone,
            'address' => '12 Nile Street, Cairo',
            'age_years' => 30,
            'consent' => true,
            'website' => '',
            'turnstile_token' => 'pass',
        ])->assertOk();

        return [
            'appointment_id' => $booked->json('data.appointment_id'),
            'manage_token' => $booked->json('data.manage_token'),
            'start_at' => $held['start_at'],
        ];
    }

    /**
     * @return array{token: string, session: string, start_at: string, duration_minutes: int}
     */
    private function hold(string $slug, User $doctor): array
    {
        $slots = $this->getJson('/api/public/clinics/'.$slug.'/availability?from=2027-03-02&to=2027-03-02')
            ->assertOk()
            ->json('data.slots');
        $start = null;
        foreach ($slots as $slot) {
            if ($slot['doctor_public_id'] === $doctor->public_id && Carbon::parse($slot['start_at'])->greaterThan(now()->addHours(2))) {
                $start = $slot['start_at'];
                break;
            }
        }
        $this->assertNotNull($start);

        $hold = $this->postJson('/api/public/clinics/'.$slug.'/holds', [
            'doctor_public_id' => $doctor->public_id,
            'start_at' => $start,
            'turnstile_token' => 'pass',
        ])->assertOk();

        return [
            'token' => $hold->json('data.token'),
            'session' => $hold->json('data.session'),
            'start_at' => $hold->json('data.summary.start_at'),
            'duration_minutes' => $hold->json('data.summary.duration_minutes'),
        ];
    }
}
