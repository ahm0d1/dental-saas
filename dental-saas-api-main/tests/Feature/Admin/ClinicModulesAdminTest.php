<?php

namespace Tests\Feature\Admin;

use App\Models\Tenant;
use Tests\TestCase;

class ClinicModulesAdminTest extends TestCase
{
    use PlatformAdminHelpers;

    public function test_admin_turns_modules_off_and_on(): void
    {
        $this->actingAsPlatformAdmin();
        $clinic = Tenant::factory()->create();

        $this->getJson('/admin/clinics/'.$clinic->id)
            ->assertOk()
            ->assertJsonPath('data.disabled_modules', []);

        $this->patchJson('/admin/clinics/'.$clinic->id, [
            'disabled_modules' => ['waitlist', 'inventory'],
        ])->assertOk()
            ->assertJsonPath('data.disabled_modules', ['inventory', 'waitlist']);

        $this->assertSame(['inventory', 'waitlist'], $clinic->fresh()->disabled_modules);
        $this->assertDatabaseHas('admin_audit_logs', [
            'action' => 'clinic.updated',
            'target_id' => $clinic->id,
        ]);

        $this->patchJson('/admin/clinics/'.$clinic->id, ['disabled_modules' => []])
            ->assertOk()
            ->assertJsonPath('data.disabled_modules', []);

        $this->assertNull($clinic->fresh()->disabled_modules);
    }

    public function test_unknown_or_repeated_modules_are_rejected(): void
    {
        $this->actingAsPlatformAdmin();
        $clinic = Tenant::factory()->create();

        $this->patchJson('/admin/clinics/'.$clinic->id, ['disabled_modules' => ['xrays']])
            ->assertUnprocessable()
            ->assertJsonValidationErrors(['disabled_modules.0']);

        $this->patchJson('/admin/clinics/'.$clinic->id, ['disabled_modules' => ['inventory', 'inventory']])
            ->assertUnprocessable();

        $this->assertNull($clinic->fresh()->disabled_modules);
    }
}
