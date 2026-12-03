<?php

namespace Tests\Feature\Admin;

use App\Enums\TenantStatus;
use App\Models\AdminUser;
use App\Models\Tenant;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Laravel\Sanctum\Sanctum;
use Tests\TestCase;

class TenantCrudTest extends TestCase
{
    use RefreshDatabase;

    private function actingAsAdmin(): AdminUser
    {
        $admin = AdminUser::factory()->create();
        Sanctum::actingAs($admin, ['*']);

        return $admin;
    }

    public function test_admin_can_list_tenants(): void
    {
        $this->actingAsAdmin();
        Tenant::factory()->count(3)->create();

        $this->getJson('/admin/tenants')->assertOk();
    }

    public function test_legacy_tenant_writes_are_rejected(): void
    {
        $this->actingAsAdmin();
        $tenant = Tenant::factory()->create([
            'name' => 'Kept Clinic',
            'status' => TenantStatus::ACTIVE,
        ]);

        $this->postJson('/admin/tenants', [
            'name' => 'Smile Clinic',
            'subdomain' => 'smile-clinic',
            'locale' => 'ar',
            'status' => 'active',
        ])->assertStatus(405);

        $this->putJson("/admin/tenants/{$tenant->id}", [
            'name' => 'Renamed Clinic',
            'status' => 'inactive',
        ])->assertStatus(405);

        $this->patchJson("/admin/tenants/{$tenant->id}", [
            'status' => 'inactive',
            'locale' => 'en',
        ])->assertStatus(405);

        $this->assertDatabaseMissing('tenants', ['subdomain' => 'smile-clinic']);
        $tenant->refresh();
        $this->assertSame('Kept Clinic', $tenant->name);
        $this->assertSame(TenantStatus::ACTIVE, $tenant->status);
    }

    public function test_admin_can_view_a_single_tenant(): void
    {
        $this->actingAsAdmin();
        $tenant = Tenant::factory()->create();

        $this->getJson("/admin/tenants/{$tenant->id}")
            ->assertOk()
            ->assertJsonPath('data.id', $tenant->id);
    }

    public function test_there_is_no_delete_route_for_tenants(): void
    {
        $this->actingAsAdmin();
        $tenant = Tenant::factory()->create();

        $this->deleteJson("/admin/tenants/{$tenant->id}")->assertStatus(405);
    }
}
