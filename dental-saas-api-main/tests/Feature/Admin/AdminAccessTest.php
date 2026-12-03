<?php

namespace Tests\Feature\Admin;

use App\Models\AdminUser;
use App\Models\Tenant;
use App\Models\User;
use App\Support\Tenancy\CurrentTenant;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Laravel\Sanctum\Sanctum;
use Tests\TestCase;

class AdminAccessTest extends TestCase
{
    use PlatformAdminHelpers;
    use RefreshDatabase;

    public function test_admin_user_can_access_admin_routes(): void
    {
        $admin = AdminUser::factory()->create();
        Sanctum::actingAs($admin, ['*']);

        $this->getJson('/admin/ping')->assertOk();
    }

    public function test_regular_tenant_user_cannot_access_admin_routes(): void
    {
        $tenant = Tenant::factory()->create();
        app(CurrentTenant::class)->set($tenant->id);
        $user = User::factory()->create(['tenant_id' => $tenant->id]);

        Sanctum::actingAs($user, ['*']);

        $this->getJson('/admin/ping')->assertForbidden();
        $this->getJson('/admin/tenants')->assertForbidden();
    }

    public function test_unauthenticated_request_cannot_access_admin_routes(): void
    {
        $this->getJson('/admin/ping')->assertUnauthorized();
    }

    public function test_admin_token_past_expiry_is_rejected(): void
    {
        $admin = AdminUser::factory()->create();
        $adminToken = $this->postJson('/admin/auth/login', [
            'email' => $admin->email,
            'password' => 'password',
        ])->assertOk()->json('data.access_token');

        $clinic = Tenant::factory()->create();
        $user = $this->makeClinicUser($clinic, 'owner');
        $clinicToken = $this->postJson('/api/v1/auth/login', [
            'email' => $user->email,
            'password' => 'password',
        ])->assertOk()->json('data.access_token');

        $this->travel(12 * 60 + 1)->minutes();

        $this->app['auth']->forgetGuards();
        $this->withToken($adminToken)->getJson('/admin/ping')->assertUnauthorized();

        $this->flushHeaders();
        $this->app['auth']->forgetGuards();
        $this->withToken($clinicToken)->getJson('/api/v1/auth/me')->assertOk();
    }
}
