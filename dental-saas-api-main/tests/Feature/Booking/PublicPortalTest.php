<?php

namespace Tests\Feature\Booking;

use App\Models\Appointment;
use App\Models\ClinicBookingSetting;
use App\Models\ClinicVisitType;
use App\Models\Tenant;
use App\Models\User;
use App\Services\Scheduling\TurnstileVerifier;
use App\Support\Tenancy\CurrentTenant;
use Illuminate\Cookie\Middleware\EncryptCookies;
use Illuminate\Support\Carbon;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Http;
use Illuminate\Support\Facades\Log;
use Illuminate\Support\Str;
use Illuminate\Testing\TestResponse;
use Illuminate\Validation\ValidationException;
use Tests\TestCase;

class PublicPortalTest extends TestCase
{
    protected function setUp(): void
    {
        parent::setUp();
        config([
            'services.turnstile.secret' => TurnstileVerifier::PASS_SECRET,
            'services.turnstile.site_key' => '1x00000000000000000000AA',
        ]);
    }

    public function test_a_booking_keeps_the_address_and_an_approximate_birth_date(): void
    {
        [$doctor] = $this->clinic('smile');
        $this->withoutMiddleware(EncryptCookies::class);
        Carbon::setTestNow(Carbon::parse('2027-01-20 09:00:00', 'Africa/Cairo')->utc());

        $this->getJson('/api/public/clinics/smile')
            ->assertOk()
            ->assertJsonPath('data.max_horizon_days', (int) ClinicBookingSetting::query()->value('max_horizon_days'));

        $start = $this->laterSlot();
        $hold = $this->postJson('/api/public/clinics/smile/holds', [
            'doctor_public_id' => $doctor->public_id,
            'type' => 'consultation',
            'start_at' => $start,
            'turnstile_token' => 'pass',
        ])->assertOk();
        $this->withCredentials()->withUnencryptedCookie('portal_session', $hold->json('data.session'));
        Carbon::setTestNow(now()->addSeconds(4));

        $body = $this->bookingBody($hold->json('data.token'), 'Sara Ali');
        unset($body['address'], $body['age_years']);
        $this->postJson('/api/public/clinics/smile/bookings', $body)
            ->assertUnprocessable()
            ->assertJsonValidationErrors(['address', 'age_years']);

        $body = $this->bookingBody($hold->json('data.token'), 'Sara Ali');
        $body['address'] = '  12   Nile Street,  Cairo ';
        $this->postJson('/api/public/clinics/smile/bookings', $body)->assertOk();

        $appointment = Appointment::query()->where('source', 'portal')->firstOrFail();
        $this->assertSame('12 Nile Street, Cairo', $appointment->submitted_address);
        $this->assertSame('1997-01-20', $appointment->submitted_date_of_birth?->toDateString());
        Carbon::setTestNow();
    }

    public function test_a_hold_on_a_closure_day_is_refused_even_when_sent_directly(): void
    {
        [$doctor] = $this->clinic('smile');
        $this->withoutMiddleware(EncryptCookies::class);
        Carbon::setTestNow(Carbon::parse('2027-01-20 09:00:00', 'Africa/Cairo')->utc());
        DB::table('clinic_closures')->insert([
            'id' => (string) Str::uuid(),
            'tenant_id' => app(CurrentTenant::class)->id(),
            'starts_on' => '2027-01-21',
            'ends_on' => '2027-01-21',
            'created_at' => now(),
            'updated_at' => now(),
        ]);

        $this->getJson('/api/public/clinics/smile/availability?type=consultation&from=2027-01-21&to=2027-01-21')
            ->assertOk()
            ->assertJsonCount(0, 'data.slots');

        $this->holdAt($doctor, '2027-01-21 12:00')
            ->assertUnprocessable()
            ->assertJsonValidationErrors(['start_at']);

        // The day after the closure is bookable as usual.
        $this->holdAt($doctor, '2027-01-22 12:00')->assertOk();
        Carbon::setTestNow();
    }

    public function test_a_hold_that_overlaps_a_break_is_refused_even_when_sent_directly(): void
    {
        [$doctor] = $this->clinic('smile');
        $this->withoutMiddleware(EncryptCookies::class);
        Carbon::setTestNow(Carbon::parse('2027-01-20 09:00:00', 'Africa/Cairo')->utc());
        DB::table('clinic_breaks')->insert([
            'id' => (string) Str::uuid(),
            'tenant_id' => app(CurrentTenant::class)->id(),
            'weekday' => 'thursday',
            'start_time' => '13:00',
            'end_time' => '14:00',
            'created_at' => now(),
            'updated_at' => now(),
        ]);

        // 12:45 runs into the break by 15 minutes; 13:00 starts inside it.
        $this->holdAt($doctor, '2027-01-21 12:45')->assertUnprocessable()->assertJsonValidationErrors(['start_at']);
        $this->holdAt($doctor, '2027-01-21 13:00')->assertUnprocessable()->assertJsonValidationErrors(['start_at']);

        // Right after the break is open.
        $this->holdAt($doctor, '2027-01-21 14:00')->assertOk();
        Carbon::setTestNow();
    }

    private function holdAt(User $doctor, string $cairoTime): TestResponse
    {
        return $this->postJson('/api/public/clinics/smile/holds', [
            'doctor_public_id' => $doctor->public_id,
            'type' => 'consultation',
            'start_at' => Carbon::parse($cairoTime, 'Africa/Cairo')->utc()->toIso8601String(),
            'turnstile_token' => 'pass',
        ]);
    }

    private function laterSlot(): string
    {
        $slots = $this->getJson('/api/public/clinics/smile/availability?type=consultation&from=2027-01-20&to=2027-01-20')
            ->assertOk()
            ->json('data.slots');
        foreach ($slots as $slot) {
            if (Carbon::parse($slot['start_at'])->greaterThan(now()->addHours(2))) {
                return $slot['start_at'];
            }
        }
        $this->fail('No later slot available.');
    }

    public function test_unknown_and_disabled_slugs_look_the_same(): void
    {
        $this->clinic('smile');
        ClinicBookingSetting::query()->update(['online_booking_enabled' => false]);

        $disabled = $this->getJson('/api/public/clinics/smile');
        $missing = $this->getJson('/api/public/clinics/nobody');

        $disabled->assertNotFound();
        $missing->assertNotFound();
        $this->assertSame($disabled->json('message'), $missing->json('message'));
    }

    public function test_a_patient_can_hold_and_submit_once(): void
    {
        [$doctor] = $this->clinic('smile');
        $this->withoutMiddleware(EncryptCookies::class);
        Carbon::setTestNow(Carbon::parse('2027-01-20 09:00:00', 'Africa/Cairo')->utc());

        $profile = $this->getJson('/api/public/clinics/smile')->assertOk();
        $this->assertSame($doctor->public_id, $profile->json('data.doctors.0.public_id'));
        $this->assertArrayNotHasKey('id', $profile->json('data.doctors.0'));

        $slots = $this->getJson('/api/public/clinics/smile/availability?type=consultation&from=2027-01-20&to=2027-01-20')
            ->assertOk()
            ->json('data.slots');
        $this->assertNotEmpty($slots);
        $start = null;
        foreach ($slots as $slot) {
            if (Carbon::parse($slot['start_at'])->greaterThan(now()->addHours(2))) {
                $start = $slot['start_at'];
                break;
            }
        }
        $this->assertNotNull($start);

        $other = $this->otherDoctor();
        $this->postJson('/api/public/clinics/smile/holds', [
            'doctor_public_id' => $other->public_id,
            'type' => 'consultation',
            'start_at' => $start,
            'turnstile_token' => 'pass',
        ])->assertUnprocessable();

        $hold = $this->postJson('/api/public/clinics/smile/holds', [
            'doctor_public_id' => $doctor->public_id,
            'type' => 'consultation',
            'start_at' => $start,
            'turnstile_token' => 'pass',
        ])->assertOk();
        $hold->assertJsonPath('data.summary.doctor_name', 'Dr Sara');
        $hold->assertJsonPath('data.summary.duration_minutes', 30);
        $this->assertArrayNotHasKey('visit_type', $hold->json('data.summary'));
        $this->assertArrayNotHasKey('phone', $hold->json('data.summary'));

        $this->withCredentials()->withUnencryptedCookie('portal_session', $hold->json('data.session'));

        $this->postJson('/api/public/clinics/smile/bookings', $this->bookingBody($hold->json('data.token'), 'Sara Ali'))
            ->assertUnprocessable()
            ->assertJsonPath('errors.hold_token.0', __('errors.portal_hold_settling'));

        Carbon::setTestNow(now()->addSeconds(4));
        $booked = $this->postJson('/api/public/clinics/smile/bookings', $this->bookingBody($hold->json('data.token'), 'Sara Ali'))
            ->assertOk();

        $again = $this->postJson('/api/public/clinics/smile/bookings', $this->bookingBody($hold->json('data.token'), 'Sara Ali'))
            ->assertOk();
        $this->assertSame($booked->json('data.appointment_id'), $again->json('data.appointment_id'));
        $this->assertSame(1, Appointment::query()->where('source', 'portal')->count());

        $this->postJson('/api/public/clinics/smile/bookings', $this->bookingBody($hold->json('data.token'), 'Nour Ali'))
            ->assertUnprocessable();

        $this->getJson('/api/public/manage/'.$booked->json('data.manage_token'))
            ->assertOk()
            ->assertJsonPath('data.status', 'pending_confirmation');

        $occupied = $this->getJson('/api/public/clinics/smile/availability?type=consultation&from=2027-01-20&to=2027-01-20')
            ->assertOk()
            ->json('data.unavailable');
        $this->assertNotEmpty($occupied);
        $this->assertArrayNotHasKey('patient_name', $occupied[0]);
        $this->assertStringNotContainsString('Sara Ali', json_encode($occupied));

        $this->postJson('/api/public/manage/'.$booked->json('data.manage_token').'/cancel')
            ->assertOk()
            ->assertJsonPath('data.status', 'cancelled')
            ->assertJsonPath('data.can_cancel', false);

        $this->getJson('/api/public/manage/not-a-real-token')->assertNotFound();

        Carbon::setTestNow();
    }

    public function test_turnstile_fails_closed_without_a_secret(): void
    {
        [$doctor] = $this->clinic('smile');
        config(['services.turnstile.secret' => '']);
        Carbon::setTestNow(Carbon::parse('2027-01-20 09:00:00', 'Africa/Cairo')->utc());
        $start = Carbon::parse('2027-01-20 11:00:00', 'Africa/Cairo')->utc()->toIso8601String();

        $this->postJson('/api/public/clinics/smile/holds', [
            'doctor_public_id' => $doctor->public_id,
            'type' => 'consultation',
            'start_at' => $start,
            'turnstile_token' => 'pass',
        ])->assertUnprocessable();

        Carbon::setTestNow();
    }

    public function test_turnstile_is_checked_on_the_hold_only(): void
    {
        [$doctor] = $this->clinic('smile');
        $this->withoutMiddleware(EncryptCookies::class);
        config(['services.turnstile.secret' => 'live-secret']);
        // Cloudflare tokens are single-use: a second siteverify with the same token fails.
        Http::fake([
            'challenges.cloudflare.com/*' => Http::sequence()
                ->push(['success' => true])
                ->push(['success' => false, 'error-codes' => ['timeout-or-duplicate']]),
        ]);
        Carbon::setTestNow(Carbon::parse('2027-01-20 09:00:00', 'Africa/Cairo')->utc());
        $start = Carbon::parse('2027-01-20 11:00:00', 'Africa/Cairo')->utc()->toIso8601String();

        $hold = $this->postJson('/api/public/clinics/smile/holds', [
            'doctor_public_id' => $doctor->public_id,
            'type' => 'consultation',
            'start_at' => $start,
            'turnstile_token' => 'one-time-token',
        ])->assertOk();
        $this->withCredentials()->withUnencryptedCookie('portal_session', $hold->json('data.session'));
        Carbon::setTestNow(now()->addSeconds(4));

        // The web app sends the same token again; the booking must not depend on it.
        $body = $this->bookingBody($hold->json('data.token'), 'Sara Ali');
        $body['turnstile_token'] = 'one-time-token';
        $this->postJson('/api/public/clinics/smile/bookings', $body)->assertOk();

        Http::assertSentCount(1);
        $this->assertSame(1, Appointment::query()->where('source', 'portal')->count());

        Carbon::setTestNow();
    }

    public function test_a_hold_needs_a_turnstile_token(): void
    {
        [$doctor] = $this->clinic('smile');
        Carbon::setTestNow(Carbon::parse('2027-01-20 09:00:00', 'Africa/Cairo')->utc());
        $start = Carbon::parse('2027-01-20 11:00:00', 'Africa/Cairo')->utc()->toIso8601String();

        $this->postJson('/api/public/clinics/smile/holds', [
            'doctor_public_id' => $doctor->public_id,
            'type' => 'consultation',
            'start_at' => $start,
        ])->assertUnprocessable()->assertJsonValidationErrors('turnstile_token');

        Carbon::setTestNow();
    }

    public function test_submit_without_a_live_hold_fails(): void
    {
        [$doctor] = $this->clinic('smile');
        $this->withoutMiddleware(EncryptCookies::class);
        Carbon::setTestNow(Carbon::parse('2027-01-20 09:00:00', 'Africa/Cairo')->utc());
        $start = Carbon::parse('2027-01-20 11:00:00', 'Africa/Cairo')->utc()->toIso8601String();

        $this->postJson('/api/public/clinics/smile/bookings', $this->bookingBody('not-a-hold', 'Sara Ali'))
            ->assertUnprocessable()
            ->assertJsonPath('errors.hold_token.0', __('errors.portal_hold_expired'));

        $hold = $this->postJson('/api/public/clinics/smile/holds', [
            'doctor_public_id' => $doctor->public_id,
            'type' => 'consultation',
            'start_at' => $start,
            'turnstile_token' => 'pass',
        ])->assertOk();
        $this->withCredentials()->withUnencryptedCookie('portal_session', $hold->json('data.session'));
        Carbon::setTestNow(now()->addMinutes(6));

        $this->postJson('/api/public/clinics/smile/bookings', $this->bookingBody($hold->json('data.token'), 'Sara Ali'))
            ->assertUnprocessable()
            ->assertJsonPath('errors.hold_token.0', __('errors.portal_hold_expired'));
        $this->assertSame(0, Appointment::query()->where('source', 'portal')->count());

        Carbon::setTestNow();
    }

    public function test_a_failed_siteverify_logs_the_cloudflare_error_codes(): void
    {
        config(['services.turnstile.secret' => 'live-secret']);
        Http::fake([
            'challenges.cloudflare.com/*' => Http::response(['success' => false, 'error-codes' => ['timeout-or-duplicate']]),
        ]);
        Log::spy();

        try {
            app(TurnstileVerifier::class)->assertValid('used-token', '127.0.0.1');
            $this->fail('A failed siteverify must throw.');
        } catch (ValidationException $exception) {
            $this->assertArrayHasKey('turnstile_token', $exception->errors());
        }

        Log::shouldHaveReceived('warning')
            ->withArgs(fn (string $message, array $context = []): bool => ($context['error_codes'] ?? null) === ['timeout-or-duplicate'])
            ->once();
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
            'contact_phone' => '0225550000',
            'timezone' => 'Africa/Cairo',
            'min_notice_minutes' => 60,
            'max_horizon_days' => 60,
            'temp_hold_minutes' => 5,
        ]);
        ClinicVisitType::query()->create([
            'key' => 'consultation',
            'duration_minutes' => 30,
            'enabled_online' => true,
        ]);

        return [$doctor];
    }

    private function otherDoctor(): User
    {
        $current = app(CurrentTenant::class)->id();
        $tenant = Tenant::factory()->create();
        app(CurrentTenant::class)->set($tenant->id);
        $doctor = User::factory()->doctor()->create(['accepts_online_booking' => true]);
        app(CurrentTenant::class)->set($current);

        return $doctor;
    }

    /**
     * @return array<string, mixed>
     */
    private function bookingBody(string $token, string $name): array
    {
        return [
            'hold_token' => $token,
            'type' => 'consultation',
            'patient_name' => $name,
            'phone' => '01012345678',
            'address' => '12 Nile Street, Cairo',
            'age_years' => 30,
            'consent' => true,
            'website' => '',
            'turnstile_token' => 'pass',
        ];
    }

    public function test_the_test_turnstile_secret_is_refused_outside_tests(): void
    {
        config(['services.turnstile.secret' => TurnstileVerifier::PASS_SECRET]);
        $this->app['env'] = 'production';

        try {
            app(TurnstileVerifier::class)->assertValid('token', '127.0.0.1');
            $this->fail('The test secret must not pass in production.');
        } catch (ValidationException $exception) {
            $this->assertArrayHasKey('turnstile_token', $exception->errors());
        } finally {
            $this->app['env'] = 'testing';
        }
    }
}
