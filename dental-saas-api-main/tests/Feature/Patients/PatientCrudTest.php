<?php

namespace Tests\Feature\Patients;

use App\Enums\UserRole;
use App\Models\Invoice;
use App\Models\Patient;
use App\Models\Tenant;
use App\Support\Tenancy\CurrentTenant;
use Tests\TestCase;

class PatientCrudTest extends TestCase
{
    public function test_a_patient_can_be_created(): void
    {
        $this->actingAsTenantUser();

        $response = $this->postJson('/api/v1/patients', [
            'full_name' => 'Ahmed Mostafa',
            'phone' => '01012345678',
            'date_of_birth' => '1990-05-20',
            'gender' => 'male',
            'address' => '123 Nile Street',
        ]);

        $response->assertCreated();
        $response->assertJsonPath('data.full_name', 'Ahmed Mostafa');
        $response->assertJsonPath('data.phone', '01012345678');
        $response->assertJsonPath('data.gender', 'male');

        $this->assertDatabaseHas('patients', [
            'full_name' => 'Ahmed Mostafa',
            'phone' => '01012345678',
        ]);
    }

    public function test_a_patient_can_be_updated(): void
    {
        $this->actingAsTenantUser();
        $patient = Patient::factory()->create(['full_name' => 'Old Name']);

        $response = $this->putJson("/api/v1/patients/{$patient->id}", [
            'full_name' => 'New Name',
        ]);

        $response->assertOk();
        $response->assertJsonPath('data.full_name', 'New Name');

        $this->assertDatabaseHas('patients', [
            'id' => $patient->id,
            'full_name' => 'New Name',
        ]);
    }

    public function test_a_shared_phone_is_saved_with_a_warning(): void
    {
        $this->actingAsTenantUser();

        Patient::factory()->create(['phone' => '01099998888']);

        $response = $this->postJson('/api/v1/patients', [
            'full_name' => 'Duplicate Phone',
            'phone' => '01099998888',
            'date_of_birth' => '1990-05-20',
            'gender' => 'male',
            'address' => 'Cairo',
        ]);

        $response->assertCreated()
            ->assertJsonPath('data.phone', '01099998888')
            ->assertJsonPath('data.phone_warning', __('errors.phone_shared'));
    }

    public function test_the_same_phone_can_exist_in_a_different_tenant(): void
    {
        $this->actingAsTenantUser();

        $otherTenant = Tenant::factory()->create();
        app(CurrentTenant::class)->set($otherTenant->id);
        Patient::factory()->create([
            'tenant_id' => $otherTenant->id,
            'phone' => '01077776666',
        ]);

        $this->actingAsTenantUser();

        $response = $this->postJson('/api/v1/patients', [
            'full_name' => 'Same Phone Other Tenant',
            'phone' => '01077776666',
            'date_of_birth' => '1990-05-20',
            'gender' => 'female',
            'address' => '456 Other Street',
        ]);

        $response->assertCreated();
    }

    public function test_updating_a_patient_can_keep_the_same_phone(): void
    {
        $this->actingAsTenantUser();
        $patient = Patient::factory()->create(['phone' => '01055554444']);

        $response = $this->putJson("/api/v1/patients/{$patient->id}", [
            'phone' => '01055554444',
            'full_name' => 'Renamed',
        ]);

        $response->assertOk();
    }

    public function test_updating_a_patient_to_another_patients_phone_warns_and_saves(): void
    {
        $this->actingAsTenantUser();
        Patient::factory()->create(['phone' => '01033332222']);
        $patient = Patient::factory()->create(['phone' => '01011110000']);

        $response = $this->putJson("/api/v1/patients/{$patient->id}", [
            'phone' => '01033332222',
        ]);

        $response->assertOk()
            ->assertJsonPath('data.phone', '01033332222')
            ->assertJsonPath('data.phone_warning', __('errors.phone_shared'));
    }

    public function test_create_requires_phone_age_gender_and_address(): void
    {
        $this->actingAsTenantUser();

        $response = $this->postJson('/api/v1/patients', [
            'full_name' => 'Missing Fields',
        ]);

        $response->assertStatus(422)
            ->assertJsonValidationErrors(['phone', 'date_of_birth', 'gender', 'address']);
    }

    public function test_phone_must_be_at_most_11_digits(): void
    {
        $this->actingAsTenantUser();

        $this->postJson('/api/v1/patients', [
            'full_name' => 'Long Phone',
            'phone' => '010123456789',
            'date_of_birth' => '1990-05-20',
            'gender' => 'male',
            'address' => 'Cairo',
        ])->assertStatus(422)->assertJsonValidationErrors(['phone']);

        $this->postJson('/api/v1/patients', [
            'full_name' => 'Formatted Phone',
            'phone' => '010-1234567',
            'date_of_birth' => '1990-05-20',
            'gender' => 'male',
            'address' => 'Cairo',
        ])->assertStatus(422)->assertJsonValidationErrors(['phone']);
    }

    public function test_index_search_is_case_insensitive_on_full_name(): void
    {
        $this->actingAsTenantUser();
        $patient = Patient::factory()->create(['full_name' => 'Ahmed Mostafa']);
        Patient::factory()->create(['full_name' => 'Other Person']);

        $response = $this->getJson('/api/v1/patients?search=ahmed+mostafa')->assertOk();

        $this->assertCount(1, $response->json('data.items'));
        $this->assertSame($patient->id, $response->json('data.items.0.id'));
    }

    public function test_a_patient_with_a_deleted_invoice_cannot_be_deleted(): void
    {
        $this->actingAsTenantUser(role: UserRole::OWNER);
        $patient = Patient::factory()->create();
        Invoice::factory()->create(['patient_id' => $patient->id])->delete();

        $this->deleteJson("/api/v1/patients/{$patient->id}")
            ->assertStatus(422);

        $this->assertDatabaseHas('patients', ['id' => $patient->id]);
    }
}
