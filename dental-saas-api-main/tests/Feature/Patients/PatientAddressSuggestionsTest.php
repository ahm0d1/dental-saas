<?php

namespace Tests\Feature\Patients;

use App\Models\Patient;
use App\Models\Tenant;
use App\Support\Tenancy\CurrentTenant;
use Tests\TestCase;

class PatientAddressSuggestionsTest extends TestCase
{
    public function test_suggestions_list_each_address_once_most_used_first(): void
    {
        $this->actingAsTenantUser();
        Patient::factory()->count(3)->create(['address' => 'Maadi, Cairo']);
        Patient::factory()->create(['address' => 'Nasr City, Cairo']);

        $response = $this->getJson('/api/v1/patients/address-suggestions');

        $response->assertOk();
        $response->assertExactJson([
            'status' => 'success',
            'data' => ['Maadi, Cairo', 'Nasr City, Cairo'],
        ]);
    }

    public function test_suggestions_do_not_include_another_clinics_addresses(): void
    {
        $tenantA = Tenant::factory()->create();
        $tenantB = Tenant::factory()->create();

        app(CurrentTenant::class)->set($tenantB->id);
        Patient::factory()->create([
            'tenant_id' => $tenantB->id,
            'address' => 'Tenant B Address',
        ]);

        $this->actingAsTenantUser($tenantA);
        Patient::factory()->create([
            'tenant_id' => $tenantA->id,
            'address' => 'Tenant A Address',
        ]);

        $response = $this->getJson('/api/v1/patients/address-suggestions');

        $response->assertOk();
        $response->assertJsonPath('data', ['Tenant A Address']);
    }

    public function test_suggestions_require_authentication(): void
    {
        $this->getJson('/api/v1/patients/address-suggestions')->assertUnauthorized();
    }
}
