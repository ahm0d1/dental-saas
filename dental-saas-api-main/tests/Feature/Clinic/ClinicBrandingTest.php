<?php

namespace Tests\Feature\Clinic;

use App\Enums\UserRole;
use App\Models\Tenant;
use App\Models\User;
use App\Support\Tenancy\CurrentTenant;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Http\UploadedFile;
use Illuminate\Support\Facades\Storage;
use Laravel\Sanctum\Sanctum;
use Tests\TestCase;

class ClinicBrandingTest extends TestCase
{
    use RefreshDatabase;

    public function test_owner_can_upload_clinic_logo_to_public_directory(): void
    {
        $tenant = Tenant::factory()->create();
        app(CurrentTenant::class)->set($tenant->id);

        $owner = User::factory()->create([
            'tenant_id' => $tenant->id,
            'role' => UserRole::OWNER,
        ]);

        Sanctum::actingAs($owner, ['*']);

        $response = $this->postJson('/api/v1/clinic/logo', [
            'logo' => UploadedFile::fake()->image('clinic-logo.png', 120, 40),
        ]);

        $response->assertOk()
            ->assertJsonPath('data.tenant.logo_url', fn ($url) => is_string($url) && str_contains($url, 'tenant-logos/'.$tenant->id))
            ->assertJsonPath('data.tenant.logo_aspect_ratio', fn ($ratio) => (float) $ratio === 3.0)
            ->assertJsonPath('data.tenant.logo_needs_light_bg', false);

        $tenant->refresh();
        $this->assertNotNull($tenant->logo_path);
        Storage::disk('public')->assertExists($tenant->logo_path);
        $this->assertEqualsWithDelta(3.0, (float) $tenant->logo_aspect_ratio, 0.001);
        $this->assertFalse($tenant->logo_needs_light_bg);

        Storage::disk('public')->deleteDirectory('tenant-logos/'.$tenant->id);
    }

    public function test_receptionist_cannot_upload_clinic_logo(): void
    {
        $tenant = Tenant::factory()->create();
        app(CurrentTenant::class)->set($tenant->id);

        $receptionist = User::factory()->create([
            'tenant_id' => $tenant->id,
            'role' => UserRole::RECEPTIONIST,
        ]);

        Sanctum::actingAs($receptionist, ['*']);

        $this->postJson('/api/v1/clinic/logo', [
            'logo' => UploadedFile::fake()->image('clinic-logo.png'),
        ])->assertForbidden();

        $this->patchJson('/api/v1/clinic/branding', [
            'logo_needs_light_bg' => true,
        ])->assertForbidden();
    }

    public function test_owner_can_toggle_logo_needs_light_background(): void
    {
        $tenant = Tenant::factory()->create();
        app(CurrentTenant::class)->set($tenant->id);

        $owner = User::factory()->create([
            'tenant_id' => $tenant->id,
            'role' => UserRole::OWNER,
        ]);

        Sanctum::actingAs($owner, ['*']);

        $this->patchJson('/api/v1/clinic/branding', [
            'logo_needs_light_bg' => true,
        ])->assertOk()
            ->assertJsonPath('data.tenant.logo_needs_light_bg', true);

        $this->assertTrue($tenant->fresh()->logo_needs_light_bg);

        $this->patchJson('/api/v1/clinic/branding', [
            'logo_needs_light_bg' => false,
        ])->assertOk()
            ->assertJsonPath('data.tenant.logo_needs_light_bg', false);

        $this->assertFalse($tenant->fresh()->logo_needs_light_bg);
    }
}
