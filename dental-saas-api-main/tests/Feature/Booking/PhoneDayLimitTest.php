<?php

namespace Tests\Feature\Booking;

use App\Models\AbuseEvent;
use App\Models\Appointment;
use App\Models\ClinicBookingSetting;
use App\Models\ClinicVisitType;
use App\Models\Patient;
use App\Models\Tenant;
use App\Models\User;
use App\Services\Scheduling\BookingLifecycleService;
use App\Services\Scheduling\TurnstileVerifier;
use App\Support\Tenancy\CurrentTenant;
use Illuminate\Cookie\Middleware\EncryptCookies;
use Illuminate\Support\Carbon;
use Illuminate\Support\Facades\DB;
use Illuminate\Testing\TestResponse;
use Illuminate\Validation\ValidationException;
use Laravel\Sanctum\Sanctum;
use Tests\TestCase;

class PhoneDayLimitTest extends TestCase
{
    protected function setUp(): void
    {
        parent::setUp();
        config([
            'services.turnstile.secret' => TurnstileVerifier::PASS_SECRET,
            'services.turnstile.site_key' => '1x00000000000000000000AA',
        ]);
        $this->withoutMiddleware(EncryptCookies::class);
        Carbon::setTestNow(Carbon::parse('2027-01-20 09:00:00', 'Africa/Cairo')->utc());
    }

    protected function tearDown(): void
    {
        Carbon::setTestNow();
        parent::tearDown();
    }

    public function test_limit_1_blocks_a_second_booking_and_other_phone_formats_are_the_same(): void
    {
        [$doctor] = $this->clinic('smile');

        $this->book($doctor, 'smile', '2027-01-20 11:00', 'Sara Ali', '01012345678')->assertOk();
        $this->book($doctor, 'smile', '2027-01-20 12:00', 'Nour Ali', '01012345678')
            ->assertUnprocessable()
            ->assertJsonPath('code', 'daily_limit_reached');

        foreach (['+20 10 1234 5678', '201012345678', '٠١٠١٢٣٤٥٦٧٨'] as $index => $phone) {
            $this->book($doctor, 'smile', '2027-01-20 '.(13 + $index).':00', 'Hana Ali', $phone)
                ->assertUnprocessable()
                ->assertJsonValidationErrors(['phone']);
        }

        $this->assertSame(1, Appointment::query()->where('source', 'portal')->count());
        $this->assertSame(1, AbuseEvent::query()->where('kind', 'daily_limit')->count());
        $this->assertStringNotContainsString('11:00', (string) $this->book($doctor, 'smile', '2027-01-20 15:00', 'Hana Ali', '01012345678')->json('message'));
    }

    public function test_the_daily_limit_message_is_arabic_when_requested(): void
    {
        [$doctor] = $this->clinic('smile');
        $this->book($doctor, 'smile', '2027-01-20 11:00', 'Sara Ali', '01012345678')->assertOk();

        $this->withHeader('Accept-Language', 'ar')
            ->book($doctor, 'smile', '2027-01-20 12:00', 'Nour Ali', '01012345678')
            ->assertUnprocessable()
            ->assertJsonPath('message', 'وصل رقم الهاتف إلى حد الحجز الأونلاين لهذا اليوم. يرجى التواصل مع العيادة.');
    }

    public function test_a_second_name_on_the_same_phone_and_day_is_blocked_even_if_the_old_setting_is_higher(): void
    {
        [$doctor] = $this->clinic('smile');
        ClinicBookingSetting::query()->update([
            'max_bookings_per_phone_per_day' => 3,
            'max_pending_per_phone' => 5,
            'max_active_upcoming_per_phone' => 5,
        ]);

        $this->book($doctor, 'smile', '2027-01-20 11:00', 'Sara Ali', '01012345678')->assertOk();
        $this->book($doctor, 'smile', '2027-01-20 11:30', 'Sara  Ali', '01012345678')
            ->assertUnprocessable()
            ->assertJsonPath('code', 'daily_limit_reached');
        $this->book($doctor, 'smile', '2027-01-20 12:00', 'Nour Ali', '01012345678')
            ->assertUnprocessable()
            ->assertJsonPath('code', 'daily_limit_reached');

        $this->assertSame(1, Appointment::query()->where('source', 'portal')->count());
    }

    public function test_cancel_then_rebook_and_expiry_then_rebook_are_allowed(): void
    {
        [$doctor] = $this->clinic('smile');
        $booked = $this->book($doctor, 'smile', '2027-01-20 11:00', 'Sara Ali', '01012345678')->assertOk();
        $this->postJson('/api/public/manage/'.$booked->json('data.manage_token').'/cancel')->assertOk();
        $this->book($doctor, 'smile', '2027-01-20 12:00', 'Nour Ali', '01012345678')->assertOk();

        $second = $this->book($doctor, 'smile', '2027-01-21 11:00', 'Hana Ali', '01055555555')->assertOk();
        Appointment::query()->whereKey($second->json('data.appointment_id'))->update([
            'pending_expires_at' => now()->subMinute(),
        ]);
        $this->artisan('bookings:expire-pending')->assertSuccessful();
        $this->book($doctor, 'smile', '2027-01-21 12:00', 'Mona Ali', '01055555555')->assertOk();
    }

    public function test_another_doctor_same_day_is_blocked_and_another_day_or_clinic_is_not(): void
    {
        [$doctor] = $this->clinic('smile');
        $other = User::factory()->doctor()->create([
            'accepts_online_booking' => true,
            'name' => 'Dr Nour',
        ]);
        $this->book($doctor, 'smile', '2027-01-20 11:00', 'Sara Ali', '01012345678')->assertOk();
        $this->book($other, 'smile', '2027-01-20 12:00', 'Nour Ali', '01012345678')
            ->assertUnprocessable()
            ->assertJsonPath('code', 'daily_limit_reached');
        $this->book($doctor, 'smile', '2027-01-21 11:00', 'Hana Ali', '01012345678')->assertOk();

        [$harbor] = $this->clinic('harbor');
        $this->book($harbor, 'harbor', '2027-01-20 11:00', 'Sara Ali', '01012345678')->assertOk();
    }

    public function test_replay_returns_the_same_booking(): void
    {
        [$doctor] = $this->clinic('smile');
        $start = Carbon::parse('2027-01-20 11:00', 'Africa/Cairo')->utc()->toIso8601String();
        $hold = $this->postJson('/api/public/clinics/smile/holds', [
            'doctor_public_id' => $doctor->public_id,
            'type' => 'consultation',
            'start_at' => $start,
            'turnstile_token' => 'pass',
        ])->assertOk();
        $this->withCredentials()->withUnencryptedCookie('portal_session', $hold->json('data.session'));
        Carbon::setTestNow(now()->addSeconds(4));
        $body = [
            'hold_token' => $hold->json('data.token'),
            'type' => 'consultation',
            'patient_name' => 'Sara Ali',
            'phone' => '01012345678',
            'address' => '12 Nile Street, Cairo',
            'age_years' => 30,
            'consent' => true,
            'website' => '',
            'turnstile_token' => 'pass',
        ];

        $booked = $this->postJson('/api/public/clinics/smile/bookings', $body)->assertOk();
        $again = $this->postJson('/api/public/clinics/smile/bookings', $body)->assertOk();

        $this->assertSame($booked->json('data.appointment_id'), $again->json('data.appointment_id'));
        $this->assertSame(1, Appointment::query()->where('source', 'portal')->count());
    }

    public function test_moving_a_booking_onto_a_full_day_is_blocked_without_counting_itself(): void
    {
        [$doctor] = $this->clinic('smile');
        $this->book($doctor, 'smile', '2027-01-20 11:00', 'Sara Ali', '01012345678')->assertOk();
        $second = $this->book($doctor, 'smile', '2027-01-21 11:00', 'Sara Ali', '01012345678')->assertOk();
        $appointment = Appointment::query()->findOrFail($second->json('data.appointment_id'));

        try {
            app(BookingLifecycleService::class)->movePending(
                $appointment,
                $doctor->id,
                Carbon::parse('2027-01-20 15:00', 'Africa/Cairo')->utc(),
                30,
            );
            $this->fail('The move should hit the daily limit.');
        } catch (ValidationException $exception) {
            $this->assertSame('daily_limit_reached', $exception->errorBag);
        }

        $this->assertSame('2027-01-21 11:00', $appointment->refresh()->scheduled_at->timezone('Africa/Cairo')->format('Y-m-d H:i'));
    }

    public function test_the_phone_day_lock_is_held_until_the_transaction_ends(): void
    {
        [$doctor] = $this->clinic('smile');
        $key = $doctor->tenant_id.':+201012345678:2027-01-20';
        config(['database.connections.locktest' => config('database.connections.pgsql')]);
        DB::purge('locktest');

        DB::transaction(function () use ($key): void {
            DB::select('select pg_advisory_xact_lock(hashtext(?::text))', [$key]);
            $other = DB::connection('locktest');
            $other->beginTransaction();
            $locked = $other->selectOne('select pg_try_advisory_xact_lock(hashtext(?::text)) as locked', [$key]);
            $this->assertFalse((bool) $locked->locked);
            $other->rollBack();
        });
    }

    public function test_settings_save_rejects_a_per_day_phone_limit(): void
    {
        $this->clinic('smile');
        Sanctum::actingAs(User::factory()->owner()->create());

        $this->putJson('/api/v1/clinic/booking-settings', [
            'max_bookings_per_phone_per_day' => 3,
        ])->assertUnprocessable()->assertJsonValidationErrors(['max_bookings_per_phone_per_day']);
    }

    public function test_staff_create_is_not_blocked_and_the_form_can_see_the_existing_time(): void
    {
        [$doctor] = $this->clinic('smile');
        $owner = User::factory()->owner()->create();
        Sanctum::actingAs($owner);
        $patient = Patient::factory()->create(['full_name' => 'Sara Ali', 'phone' => '01012345678']);

        $this->postJson('/api/v1/appointments', [
            'patient_id' => $patient->id,
            'doctor_id' => $doctor->id,
            'scheduled_at' => Carbon::parse('2027-01-20 15:00', 'Africa/Cairo')->utc()->toIso8601String(),
            'duration_minutes' => 30,
        ])->assertCreated();

        $this->book($doctor, 'smile', '2027-01-20 11:00', 'Nour Ali', '01012345678')
            ->assertUnprocessable()
            ->assertJsonPath('code', 'daily_limit_reached');

        $this->postJson('/api/v1/appointments', [
            'patient_id' => $patient->id,
            'doctor_id' => $doctor->id,
            'scheduled_at' => Carbon::parse('2027-01-20 16:00', 'Africa/Cairo')->utc()->toIso8601String(),
            'duration_minutes' => 30,
        ])->assertCreated();

        $this->getJson('/api/v1/appointments/same-day-notice?patient_id='.$patient->id.'&on=2027-01-20')
            ->assertOk()
            ->assertJsonPath('data.times', ['15:00', '16:00']);
    }

    public function test_the_requests_list_counts_bookings_from_the_same_phone_today(): void
    {
        [$doctor] = $this->clinic('smile');
        $this->book($doctor, 'smile', '2027-01-20 11:00', 'Sara Ali', '01012345678')->assertOk();
        $owner = User::factory()->owner()->create();
        Sanctum::actingAs($owner);
        $patient = Patient::factory()->create(['full_name' => 'Sara Ali', 'phone' => '01012345678']);
        $this->postJson('/api/v1/appointments', [
            'patient_id' => $patient->id,
            'doctor_id' => $doctor->id,
            'scheduled_at' => Carbon::parse('2027-01-20 15:00', 'Africa/Cairo')->utc()->toIso8601String(),
            'duration_minutes' => 30,
        ])->assertCreated();

        $pending = $this->getJson('/api/v1/booking-requests')->assertOk()->json('data.pending');

        $this->assertCount(1, $pending);
        $this->assertSame(2, $pending[0]['phone_requests_today']);
    }

    public function test_each_online_booking_creates_a_notification_and_the_request_count(): void
    {
        [$doctor] = $this->clinic('smile');
        $this->book($doctor, 'smile', '2027-01-20 11:00', 'Sara Ali', '01012345678')->assertOk();
        Sanctum::actingAs(User::factory()->owner()->create());

        $this->getJson('/api/v1/booking-alerts')
            ->assertOk()
            ->assertJsonPath('data.pending_requests', 1)
            ->assertJsonPath('data.unread', 1)
            ->assertJsonPath('data.items.0.type', 'booking.pending')
            ->assertJsonPath('data.items.0.body', 'Sara Ali');

        $this->postJson('/api/v1/booking-alerts/read')->assertOk();
        $this->getJson('/api/v1/booking-alerts')->assertJsonPath('data.unread', 0)->assertJsonPath('data.pending_requests', 1);
    }

    /**
     * @return array{0: User}
     */
    private function clinic(string $slug): array
    {
        $tenant = Tenant::factory()->create(['working_hours' => null]);
        app(CurrentTenant::class)->set($tenant->id);
        $doctor = User::factory()->doctor()->create([
            'accepts_online_booking' => true,
            'name' => 'Dr Sara',
        ]);
        ClinicBookingSetting::query()->create([
            'slug' => $slug,
            'online_booking_enabled' => true,
            'public_name' => 'Smile',
            'timezone' => 'Africa/Cairo',
            'min_notice_minutes' => 60,
            'max_horizon_days' => 60,
            'temp_hold_minutes' => 5,
            'max_bookings_per_phone_per_day' => 1,
            'max_pending_per_phone' => 2,
            'max_active_upcoming_per_phone' => 3,
        ]);
        ClinicVisitType::query()->create([
            'key' => 'consultation',
            'duration_minutes' => 30,
            'enabled_online' => true,
        ]);

        return [$doctor];
    }

    private function book(User $doctor, string $slug, string $local, string $name, string $phone): TestResponse
    {
        $start = Carbon::parse($local, 'Africa/Cairo')->utc()->toIso8601String();
        $hold = $this->postJson('/api/public/clinics/'.$slug.'/holds', [
            'doctor_public_id' => $doctor->public_id,
            'type' => 'consultation',
            'start_at' => $start,
            'turnstile_token' => 'pass',
        ])->assertOk();
        $this->withCredentials()->withUnencryptedCookie('portal_session', $hold->json('data.session'));
        Carbon::setTestNow(now()->addSeconds(4));

        return $this->postJson('/api/public/clinics/'.$slug.'/bookings', [
            'hold_token' => $hold->json('data.token'),
            'type' => 'consultation',
            'patient_name' => $name,
            'phone' => $phone,
            'address' => '12 Nile Street, Cairo',
            'age_years' => 30,
            'consent' => true,
            'website' => '',
            'turnstile_token' => 'pass',
        ]);
    }
}
