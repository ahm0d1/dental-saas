<?php

namespace Tests\Feature\Services;

use App\Enums\TreatmentCategory;
use App\Enums\TreatmentScope;
use App\Enums\UserRole;
use App\Models\Tenant;
use App\Models\TreatmentTemplate;
use App\Models\User;
use App\Support\Tenancy\CurrentTenant;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Laravel\Sanctum\Sanctum;
use Tests\TestCase;

class TreatmentTemplateBookingDefaultTest extends TestCase
{
    use RefreshDatabase;

    private Tenant $tenant;

    private User $owner;

    protected function setUp(): void
    {
        parent::setUp();

        $this->tenant = Tenant::factory()->create();
        app(CurrentTenant::class)->set($this->tenant->id);
        $this->owner = User::factory()->create(['tenant_id' => $this->tenant->id, 'role' => UserRole::OWNER]);
        Sanctum::actingAs($this->owner, ['*']);
    }

    public function test_owner_sets_booking_default_and_previous_default_is_cleared(): void
    {
        $first = $this->createService();
        $second = $this->createService();

        $this->putJson("/api/v1/treatment-templates/{$first->id}/booking-default")
            ->assertOk()
            ->assertJsonPath('data.is_booking_default', true);

        $this->putJson("/api/v1/treatment-templates/{$second->id}/booking-default")
            ->assertOk()
            ->assertJsonPath('data.is_booking_default', true);

        $this->assertFalse($first->fresh()->is_booking_default);
        $this->assertTrue($second->fresh()->is_booking_default);
    }

    public function test_owner_clears_booking_default(): void
    {
        $service = $this->createService(['is_booking_default' => true]);

        $this->deleteJson("/api/v1/treatment-templates/{$service->id}/booking-default")
            ->assertOk()
            ->assertJsonPath('data.is_booking_default', false);

        $this->assertFalse($service->fresh()->is_booking_default);
    }

    public function test_list_returns_booking_default_flag(): void
    {
        $service = $this->createService(['is_booking_default' => true]);

        $this->getJson('/api/v1/treatment-templates?kind=visit&active=true&paginate=false')
            ->assertOk()
            ->assertJsonPath('data.0.id', $service->id)
            ->assertJsonPath('data.0.is_booking_default', true);
    }

    public function test_only_active_visit_service_can_be_booking_default(): void
    {
        $clinical = $this->createService([
            'category' => TreatmentCategory::MEDICAL,
            'scope' => TreatmentScope::TOOTH,
        ]);
        $inactive = $this->createService(['is_active' => false]);

        $this->putJson("/api/v1/treatment-templates/{$clinical->id}/booking-default")
            ->assertUnprocessable()
            ->assertJsonValidationErrors(['template']);

        $this->putJson("/api/v1/treatment-templates/{$inactive->id}/booking-default")
            ->assertUnprocessable()
            ->assertJsonValidationErrors(['template']);
    }

    public function test_deactivating_default_service_clears_the_default(): void
    {
        $service = $this->createService(['is_booking_default' => true]);

        $this->patchJson("/api/v1/treatment-templates/{$service->id}/toggle-active")
            ->assertOk()
            ->assertJsonPath('data.is_active', false)
            ->assertJsonPath('data.is_booking_default', false);
    }

    public function test_changing_default_service_to_clinical_clears_the_default(): void
    {
        $service = $this->createService(['is_booking_default' => true]);

        $this->putJson("/api/v1/treatment-templates/{$service->id}", [
            'category' => TreatmentCategory::MEDICAL->value,
            'scope' => TreatmentScope::TOOTH->value,
        ])->assertOk()
            ->assertJsonPath('data.is_booking_default', false);
    }

    public function test_editing_default_service_keeps_the_default(): void
    {
        $service = $this->createService(['is_booking_default' => true]);

        $this->putJson("/api/v1/treatment-templates/{$service->id}", ['default_price' => 300])
            ->assertOk()
            ->assertJsonPath('data.is_booking_default', true);
    }

    public function test_booking_default_cannot_be_set_through_create_or_update(): void
    {
        $service = $this->createService();

        $this->putJson("/api/v1/treatment-templates/{$service->id}", ['is_booking_default' => true])
            ->assertOk()
            ->assertJsonPath('data.is_booking_default', false);
    }

    public function test_receptionist_and_doctor_cannot_change_booking_default(): void
    {
        $service = $this->createService();

        foreach ([User::factory()->receptionist(), User::factory()->doctor()] as $factory) {
            Sanctum::actingAs($factory->create(['tenant_id' => $this->tenant->id]), ['*']);

            $this->putJson("/api/v1/treatment-templates/{$service->id}/booking-default")->assertForbidden();
            $this->deleteJson("/api/v1/treatment-templates/{$service->id}/booking-default")->assertForbidden();
        }

        $this->assertFalse($service->fresh()->is_booking_default);
    }

    public function test_each_clinic_keeps_its_own_booking_default(): void
    {
        $service = $this->createService(['is_booking_default' => true]);

        $otherTenant = Tenant::factory()->create();
        app(CurrentTenant::class)->set($otherTenant->id);
        $otherService = $this->createService(['is_booking_default' => true]);
        app(CurrentTenant::class)->set($this->tenant->id);

        $this->putJson("/api/v1/treatment-templates/{$otherService->id}/booking-default")->assertNotFound();

        $this->assertTrue($service->fresh()->is_booking_default);
        $this->assertTrue(TreatmentTemplate::withoutGlobalScopes()->find($otherService->id)->is_booking_default);
    }

    private function createService(array $overrides = []): TreatmentTemplate
    {
        $isDefault = (bool) ($overrides['is_booking_default'] ?? false);
        unset($overrides['is_booking_default']);

        $service = TreatmentTemplate::query()->create(array_merge([
            'name_ar' => 'كشف '.uniqid(),
            'name_en' => 'Visit '.uniqid(),
            'category' => TreatmentCategory::VISIT,
            'scope' => TreatmentScope::FULL_MOUTH,
            'default_price' => 200,
            'estimated_duration_minutes' => 30,
            'is_active' => true,
        ], $overrides));

        if ($isDefault) {
            $service->forceFill(['is_booking_default' => true])->save();
        }

        return $service;
    }
}
