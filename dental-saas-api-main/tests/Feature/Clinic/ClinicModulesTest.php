<?php

namespace Tests\Feature\Clinic;

use App\Models\ClinicBookingSetting;
use App\Models\Tenant;
use App\Models\User;
use App\Support\Tenancy\CurrentTenant;
use Laravel\Sanctum\Sanctum;
use Tests\TestCase;

class ClinicModulesTest extends TestCase
{
    /**
     * @param  list<string>|null  $disabled
     */
    private function ownerOf(?array $disabled): User
    {
        $tenant = Tenant::factory()->create(['disabled_modules' => $disabled]);
        app(CurrentTenant::class)->set($tenant->id);
        $owner = User::factory()->owner()->create();
        Sanctum::actingAs($owner, ['*']);

        return $owner;
    }

    public function test_every_module_is_on_by_default(): void
    {
        $this->ownerOf(null);

        $this->getJson('/api/v1/inventory-items')->assertOk();
        $this->getJson('/api/v1/medicines')->assertOk();

        $this->getJson('/api/v1/auth/me')
            ->assertOk()
            ->assertJsonPath('data.user.permissions.inventory:view', true)
            ->assertJsonPath('data.user.tenant.disabled_modules', []);
    }

    public function test_a_disabled_module_is_closed_even_for_the_owner(): void
    {
        $this->ownerOf(['inventory', 'prescriptions']);

        $this->getJson('/api/v1/inventory-items')
            ->assertForbidden()
            ->assertJsonPath('code', 'module_disabled');
        $this->getJson('/api/v1/medicines')
            ->assertForbidden()
            ->assertJsonPath('code', 'module_disabled');

        $this->getJson('/api/v1/patients')->assertOk();
    }

    public function test_permissions_of_a_disabled_module_are_off_and_hidden_from_the_editor(): void
    {
        $this->ownerOf(['inventory']);

        $this->getJson('/api/v1/auth/me')
            ->assertOk()
            ->assertJsonPath('data.user.permissions.inventory:view', false)
            ->assertJsonPath('data.user.permissions.inventory:alerts', false)
            ->assertJsonPath('data.user.permissions.patient:view', true)
            ->assertJsonPath('data.user.tenant.disabled_modules', ['inventory']);

        $editor = $this->getJson('/api/v1/role-permissions')->assertOk();
        $keys = array_column($editor->json('data.catalog'), 'key');

        $this->assertNotContains('inventory:view', $keys);
        $this->assertContains('patient:view', $keys);
        // Saved values stay, so turning the module back on restores them.
        $this->assertArrayHasKey('inventory:view', $editor->json('data.roles.0.permissions'));
    }

    public function test_treasury_off_closes_the_treasury_but_keeps_expenses(): void
    {
        $this->ownerOf(['treasury']);

        $this->getJson('/api/v1/treasury/status')
            ->assertForbidden()
            ->assertJsonPath('code', 'module_disabled');
        $this->getJson('/api/v1/expenses')->assertOk();
        $this->getJson('/api/v1/auth/me')
            ->assertJsonPath('data.user.permissions.treasury:view', false)
            ->assertJsonPath('data.user.permissions.expense:view', true);
    }

    public function test_the_booking_portal_is_unavailable_without_its_module(): void
    {
        $tenant = Tenant::factory()->create(['disabled_modules' => ['online_booking']]);
        app(CurrentTenant::class)->set($tenant->id);
        ClinicBookingSetting::query()->create([
            'slug' => 'smile',
            'online_booking_enabled' => true,
            'public_name' => 'Smile',
            'contact_phone' => '0225550000',
            'timezone' => 'Africa/Cairo',
            'min_notice_minutes' => 60,
            'max_horizon_days' => 60,
            'temp_hold_minutes' => 5,
        ]);
        app(CurrentTenant::class)->clear();

        $this->getJson('/api/public/clinics/smile')->assertNotFound();

        $tenant->update(['disabled_modules' => null]);

        $this->getJson('/api/public/clinics/smile')->assertOk();
    }
}
