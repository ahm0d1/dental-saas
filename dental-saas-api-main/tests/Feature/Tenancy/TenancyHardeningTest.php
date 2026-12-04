<?php

namespace Tests\Feature\Tenancy;

use App\Models\AdminUser;
use App\Models\AuditLog;
use App\Models\ClinicMember;
use App\Models\Tenant;
use App\Models\User;
use App\Support\Tenancy\CurrentTenant;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Testing\TestResponse;
use Laravel\Sanctum\Sanctum;
use Tests\TestCase;

class TenancyHardeningTest extends TestCase
{
    use RefreshDatabase;

    private function userIn(Tenant $clinic, string $role = 'doctor'): User
    {
        app(CurrentTenant::class)->set($clinic->id);
        $user = User::factory()->{$role}()->create();
        app(CurrentTenant::class)->clear();

        return $user;
    }

    private function useReverb(): void
    {
        config([
            'broadcasting.default' => 'reverb',
            'broadcasting.connections.reverb.key' => 'test-key',
            'broadcasting.connections.reverb.secret' => 'test-secret',
            'broadcasting.connections.reverb.app_id' => 'test-app',
        ]);

        // Channels are bound to the default driver at boot (null in phpunit.xml).
        require base_path('routes/channels.php');
    }

    private function authorizeChannel(string $token, string $channel): TestResponse
    {
        return $this->withToken($token)->post('/broadcasting/auth', [
            'socket_id' => '1234.5678',
            'channel_name' => $channel,
        ], ['Accept' => 'application/json']);
    }

    // ── T1: user channel compares UUIDs as strings ───────────────

    public function test_user_channel_is_only_open_to_its_own_user(): void
    {
        $this->useReverb();
        $userA = $this->userIn(Tenant::factory()->create());
        $userB = $this->userIn(Tenant::factory()->create());

        // Both ids start with the same digits, so an (int) cast made them equal.
        $this->assertSame((int) $userA->id, (int) $userB->id);

        $token = $userA->createToken('api_token')->plainTextToken;

        $this->authorizeChannel($token, "private-App.Models.User.{$userB->id}")->assertForbidden();
        $this->authorizeChannel($token, "private-App.Models.User.{$userA->id}")->assertOk();
    }

    // ── T2: channel auth goes through the tenant middleware ──────

    public function test_revoked_clinic_membership_cannot_authorize_channels(): void
    {
        $this->useReverb();
        $clinic = Tenant::factory()->create();
        $doctor = $this->userIn($clinic);
        $token = $doctor->createToken('api_token')->plainTextToken;
        $channel = "private-tenant.{$clinic->id}.doctor.{$doctor->id}";

        $this->authorizeChannel($token, $channel)->assertOk();

        ClinicMember::query()
            ->where('clinic_id', $clinic->id)
            ->where('user_id', $doctor->id)
            ->update(['is_active' => false]);

        $this->authorizeChannel($token, $channel)->assertForbidden();
        $this->authorizeChannel($token, "private-App.Models.User.{$doctor->id}")->assertForbidden();
    }

    public function test_platform_admin_token_cannot_authorize_clinic_channels(): void
    {
        $this->useReverb();
        $clinic = Tenant::factory()->create();
        $doctor = $this->userIn($clinic);
        $admin = AdminUser::factory()->create();
        $token = $admin->createToken('admin')->plainTextToken;

        $this->authorizeChannel($token, "private-tenant.{$clinic->id}.doctor.{$doctor->id}")->assertForbidden();
        $this->authorizeChannel($token, "private-App.Models.User.{$admin->id}")->assertForbidden();
    }

    // ── T3 / T5: audit log filters ───────────────────────────────

    public function test_audit_log_user_filter_only_accepts_users_of_the_same_clinic(): void
    {
        $clinicA = Tenant::factory()->create();
        $ownerA = $this->userIn($clinicA, 'owner');
        $doctorA = $this->userIn($clinicA);
        $doctorB = $this->userIn(Tenant::factory()->create());

        Sanctum::actingAs($ownerA, ['*']);

        $this->getJson("/api/v1/audit-logs?user_id={$doctorB->id}")
            ->assertStatus(422)
            ->assertJsonValidationErrors(['user_id']);

        $this->getJson("/api/v1/audit-logs?user_id={$doctorA->id}")->assertOk();
    }

    public function test_audit_log_page_size_is_capped(): void
    {
        $clinic = Tenant::factory()->create();
        $owner = $this->userIn($clinic, 'owner');
        app(CurrentTenant::class)->set($clinic->id);
        AuditLog::factory()->create(['user_id' => $owner->id]);
        app(CurrentTenant::class)->clear();

        Sanctum::actingAs($owner, ['*']);

        $this->getJson('/api/v1/audit-logs?per_page=101')
            ->assertStatus(422)
            ->assertJsonValidationErrors(['per_page']);

        $this->getJson('/api/v1/audit-logs?per_page=100')->assertOk();
    }
}
