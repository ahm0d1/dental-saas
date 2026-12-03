<?php

namespace Tests\Feature\Whatsapp;

use App\Enums\UserRole;
use App\Models\Tenant;
use App\Models\WhatsappAccount;
use App\Models\WhatsappMessage;
use Illuminate\Support\Facades\Http;
use Tests\TestCase;

class ClinicWhatsappPageTest extends TestCase
{
    public function test_the_owner_sees_this_months_usage_and_remaining_allowance(): void
    {
        $owner = $this->actingAsTenantUser(role: UserRole::OWNER);
        WhatsappAccount::query()->create([
            'tenant_id' => $owner->tenant_id,
            'session_name' => 'clinic-own',
            'status' => 'working',
            'enabled' => true,
            'monthly_limit' => 100,
            'phone_e164' => '+201012345678',
        ]);
        WhatsappMessage::query()->create([
            'tenant_id' => $owner->tenant_id,
            'type' => 'confirmation',
            'idempotency_key' => 'confirm-own',
            'phone_e164' => '+201012345678',
            'body' => 'confirmed',
            'status' => 'sent',
            'sent_at' => now(),
        ]);
        $other = Tenant::factory()->create();
        WhatsappMessage::query()->create([
            'tenant_id' => $other->id,
            'type' => 'confirmation',
            'idempotency_key' => 'confirm-other',
            'body' => 'other clinic',
            'status' => 'sent',
            'sent_at' => now(),
        ]);

        $response = $this->getJson('/api/v1/clinic/whatsapp')->assertOk();

        $response->assertJsonPath('data.usage.used', 1);
        $response->assertJsonPath('data.usage.remaining', 99);
        $response->assertJsonPath('data.usage.confirmations', 1);
        $response->assertJsonPath('data.account.phone_masked', '2010••••78');
        $this->assertCount(1, $response->json('data.messages'));
        $this->assertArrayNotHasKey('phone_e164', $response->json('data.messages.0'));
    }

    public function test_a_receptionist_cannot_open_the_clinic_whatsapp_page(): void
    {
        $this->actingAsTenantUser(role: UserRole::RECEPTIONIST);

        $this->getJson('/api/v1/clinic/whatsapp')->assertForbidden();
    }

    public function test_connecting_creates_a_session_for_the_current_clinic_only(): void
    {
        config([
            'services.waha.base_url' => 'https://waha.test',
            'services.waha.key' => 'test-key',
        ]);
        Http::fake([
            'https://waha.test/api/sessions/*' => Http::response(['message' => 'Session not found'], 404),
            'https://waha.test/api/sessions' => Http::response(['status' => 'SCAN_QR_CODE'], 201),
        ]);
        $owner = $this->actingAsTenantUser(role: UserRole::OWNER);

        $this->postJson('/api/v1/clinic/whatsapp/connect')->assertOk()
            ->assertJsonPath('data.account.status', 'scan_qr')
            ->assertJsonPath('data.account.enabled', true);

        $account = WhatsappAccount::query()->where('tenant_id', $owner->tenant_id)->firstOrFail();
        $this->assertSame('c'.substr(str_replace('-', '', (string) $owner->tenant_id), 0, 20), $account->session_name);
        $this->assertSame(1, WhatsappAccount::query()->count());
    }

    public function test_reconnecting_a_stopped_session_starts_it_again_instead_of_creating_it(): void
    {
        config([
            'services.waha.base_url' => 'https://waha.test',
            'services.waha.key' => 'test-key',
        ]);
        $owner = $this->actingAsTenantUser(role: UserRole::OWNER);
        WhatsappAccount::query()->create([
            'tenant_id' => $owner->tenant_id,
            'session_name' => 'clinic-a',
            'status' => 'stopped',
            'enabled' => true,
        ]);
        $calls = [];
        Http::fake(function ($request) use (&$calls) {
            $calls[] = $request->method().' '.parse_url($request->url(), PHP_URL_PATH);

            return $request->method() === 'GET'
                ? Http::response(['status' => 'STOPPED'])
                : Http::response(['status' => 'STARTING']);
        });

        $this->postJson('/api/v1/clinic/whatsapp/connect')->assertOk()
            ->assertJsonPath('data.account.status', 'starting');

        $this->assertSame([
            'GET /api/sessions/clinic-a',
            'PUT /api/sessions/clinic-a',
            'POST /api/sessions/clinic-a/start',
        ], $calls);
    }

    public function test_reconnecting_a_session_that_waits_for_a_qr_scan_changes_nothing(): void
    {
        config([
            'services.waha.base_url' => 'https://waha.test',
            'services.waha.key' => 'test-key',
        ]);
        $owner = $this->actingAsTenantUser(role: UserRole::OWNER);
        WhatsappAccount::query()->create([
            'tenant_id' => $owner->tenant_id,
            'session_name' => 'clinic-a',
            'status' => 'unknown',
            'enabled' => true,
        ]);
        Http::fake([
            'https://waha.test/api/sessions/clinic-a' => Http::response(['status' => 'SCAN_QR_CODE']),
        ]);

        $this->postJson('/api/v1/clinic/whatsapp/connect')->assertOk()
            ->assertJsonPath('data.account.status', 'scan_qr');
        Http::assertSentCount(1);
    }

    public function test_an_unreachable_waha_keeps_the_status_and_returns_a_translated_error(): void
    {
        config([
            'services.waha.base_url' => 'https://waha.test',
            'services.waha.key' => 'test-key',
        ]);
        $owner = $this->actingAsTenantUser(role: UserRole::OWNER);
        WhatsappAccount::query()->create([
            'tenant_id' => $owner->tenant_id,
            'session_name' => 'clinic-a',
            'status' => 'working',
            'enabled' => true,
        ]);
        Http::fake(['https://waha.test/*' => Http::response('down', 503)]);

        $this->postJson('/api/v1/clinic/whatsapp/connect')->assertUnprocessable()
            ->assertJsonPath('errors.session.0', __('errors.whatsapp_unreachable'));
        $this->postJson('/api/v1/clinic/whatsapp/refresh')->assertOk()
            ->assertJsonPath('data.account.status', 'working');
        $this->assertNotNull(WhatsappAccount::query()->value('last_error'));
    }
}
