<?php

namespace Tests\Feature\Admin;

use App\Models\Tenant;
use Tests\TestCase;

class ClinicSubdomainRulesTest extends TestCase
{
    use PlatformAdminHelpers;

    public function test_new_clinic_id_is_trimmed_and_lowercased(): void
    {
        $this->actingAsPlatformAdmin();

        $this->postJson('/admin/clinics', [
            'name' => 'Ayman Clinic',
            'subdomain' => '  Dr-Ayman  ',
        ])->assertCreated()
            ->assertJsonPath('data.subdomain', 'dr-ayman');

        $this->assertDatabaseHas('tenants', ['subdomain' => 'dr-ayman']);
    }

    public function test_new_clinic_id_rejects_underscores_spaces_and_edge_dashes(): void
    {
        $this->actingAsPlatformAdmin();
        $before = Tenant::query()->count();

        foreach (['dr_ayman', 'dr ayman', '-dr', 'dr-', 'dr--ayman', 'عيادة'] as $value) {
            $this->postJson('/admin/clinics', ['name' => 'Clinic', 'subdomain' => $value])
                ->assertUnprocessable()
                ->assertJsonValidationErrors('subdomain');
        }

        $this->assertSame($before, Tenant::query()->count());
    }

    public function test_clinic_id_is_unique_without_regard_to_case(): void
    {
        $this->actingAsPlatformAdmin();
        Tenant::factory()->create(['subdomain' => 'TestClinic']);

        $this->postJson('/admin/clinics', ['name' => 'Copy', 'subdomain' => 'testclinic'])
            ->assertUnprocessable()
            ->assertJsonValidationErrors('subdomain');
    }

    public function test_saving_an_old_mixed_case_clinic_without_changing_its_id_still_works(): void
    {
        $this->actingAsPlatformAdmin();
        $clinic = Tenant::factory()->create(['name' => 'Old', 'subdomain' => 'DR-Ayman-Elashmaoy']);

        $this->patchJson('/admin/clinics/'.$clinic->id, [
            'name' => 'Old renamed',
            'subdomain' => 'DR-Ayman-Elashmaoy',
        ])->assertOk()
            ->assertJsonPath('data.name', 'Old renamed')
            ->assertJsonPath('data.subdomain', 'DR-Ayman-Elashmaoy');
    }

    public function test_changing_a_clinic_id_applies_the_new_rules(): void
    {
        $this->actingAsPlatformAdmin();
        $clinic = Tenant::factory()->create(['subdomain' => 'DR-Ayman']);
        Tenant::factory()->create(['subdomain' => 'taken-id']);

        $this->patchJson('/admin/clinics/'.$clinic->id, ['subdomain' => 'dr_ayman'])
            ->assertUnprocessable()
            ->assertJsonValidationErrors('subdomain');

        $this->patchJson('/admin/clinics/'.$clinic->id, ['subdomain' => 'Taken-ID'])
            ->assertUnprocessable()
            ->assertJsonValidationErrors('subdomain');

        $this->patchJson('/admin/clinics/'.$clinic->id, ['subdomain' => 'DR-AYMAN '])
            ->assertOk()
            ->assertJsonPath('data.subdomain', 'dr-ayman');
    }

    public function test_format_message_is_translated(): void
    {
        $this->actingAsPlatformAdmin();

        $this->withHeader('Accept-Language', 'ar')
            ->postJson('/admin/clinics', ['name' => 'Clinic', 'subdomain' => 'dr_ayman'])
            ->assertUnprocessable()
            ->assertJsonPath('errors.subdomain.0', __('clinic.subdomain.format', [], 'ar'));
    }
}
