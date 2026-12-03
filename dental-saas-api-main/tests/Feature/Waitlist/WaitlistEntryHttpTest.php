<?php

namespace Tests\Feature\Waitlist;

use App\Enums\UserRole;
use App\Enums\WaitlistStatus;
use App\Models\Patient;
use App\Models\Tenant;
use App\Models\TreatmentTemplate;
use App\Models\User;
use App\Models\WaitlistEntry;
use App\Support\Tenancy\CurrentTenant;
use Tests\TestCase;

class WaitlistEntryHttpTest extends TestCase
{
    public function test_doctor_is_forbidden_on_every_waitlist_route(): void
    {
        $tenant = Tenant::factory()->create();
        $this->actingAsTenantUser($tenant, UserRole::OWNER);
        $entry = WaitlistEntry::factory()->create();

        $this->actingAsTenantUser($tenant, UserRole::DOCTOR);
        $this->assertWaitlistForbidden($entry->id);
    }

    public function test_receptionist_is_forbidden_until_the_owner_grants_waitlist_permissions(): void
    {
        $tenant = Tenant::factory()->create();
        $this->actingAsTenantUser($tenant, UserRole::OWNER);
        $entry = WaitlistEntry::factory()->create();

        $this->actingAsTenantUser($tenant, UserRole::RECEPTIONIST);
        $this->assertWaitlistForbidden($entry->id);

        $this->actingAsTenantUser($tenant, UserRole::OWNER);
        $this->putJson('/api/v1/role-permissions/receptionist', [
            'permissions' => [
                'waitlist:view' => true,
                'waitlist:manage' => true,
            ],
        ])->assertOk();

        $this->actingAsTenantUser($tenant, UserRole::RECEPTIONIST);
        $this->getJson('/api/v1/waitlist')->assertOk();
        $patient = Patient::factory()->create();
        $this->postJson('/api/v1/waitlist', [
            'patient_id' => $patient->id,
            'duration_minutes' => 30,
            ...$this->futureSlot(),
        ])->assertCreated();
    }

    public function test_owner_can_list_the_waitlist(): void
    {
        $tenant = Tenant::factory()->create();
        $this->actingAsTenantUser($tenant, UserRole::OWNER);
        $entry = WaitlistEntry::factory()->create();
        $doctor = User::factory()->doctor()->create();

        $this->getJson('/api/v1/waitlist')
            ->assertOk()
            ->assertJsonPath('data.items.0.id', $entry->id)
            ->assertJsonPath('data.items.0.status', 'waiting')
            ->assertJsonPath('data.items.0.date_from', '2026-11-02')
            ->assertJsonPath('data.items.0.date_to', null)
            ->assertJsonPath('data.items.0.time_from', null)
            ->assertJsonPath('data.items.0.time_to', null);

        $this->getJson('/api/v1/waitlist/matches?'.http_build_query([
            'doctor_id' => $doctor->id,
            'date' => '2026-11-02',
            'time' => '10:00',
            'duration_minutes' => 30,
        ]))->assertOk();
    }

    public function test_another_tenant_entry_is_not_found_for_update_delete_or_book(): void
    {
        $tenantB = Tenant::factory()->create();
        app(CurrentTenant::class)->set($tenantB->id);
        $entry = WaitlistEntry::factory()->create();

        $this->actingAsTenantUser(role: UserRole::OWNER);

        $this->patchJson("/api/v1/waitlist/{$entry->id}", ['notes' => 'nope'])->assertNotFound();
        $this->deleteJson("/api/v1/waitlist/{$entry->id}")->assertNotFound();
        $this->postJson("/api/v1/waitlist/{$entry->id}/book", [
            'doctor_id' => User::factory()->doctor()->create()->id,
            'scheduled_at' => $this->scheduledAtWithinClinicHours(),
            'duration_minutes' => 30,
        ])->assertNotFound();
    }

    public function test_store_validation_rejects_bad_duration_doctor_and_status(): void
    {
        $this->actingAsTenantUser(role: UserRole::OWNER);
        $patient = Patient::factory()->create();
        $receptionist = User::factory()->receptionist()->create();
        $slot = $this->futureSlot();

        $this->postJson('/api/v1/waitlist', [
            'patient_id' => $patient->id,
            'duration_minutes' => 4,
            ...$slot,
        ])->assertUnprocessable()->assertJsonValidationErrors(['duration_minutes']);

        $this->postJson('/api/v1/waitlist', [
            'patient_id' => $patient->id,
            'duration_minutes' => 121,
            ...$slot,
        ])->assertUnprocessable()->assertJsonValidationErrors(['duration_minutes']);

        $this->postJson('/api/v1/waitlist', [
            'patient_id' => $patient->id,
            'duration_minutes' => 30,
            'preferred_doctor_id' => $receptionist->id,
            ...$slot,
        ])->assertUnprocessable()->assertJsonValidationErrors(['preferred_doctor_id']);

        $this->postJson('/api/v1/waitlist', [
            'patient_id' => $patient->id,
            'duration_minutes' => 30,
            'status' => 'booked',
            ...$slot,
        ])->assertUnprocessable()->assertJsonValidationErrors(['status']);

        $this->assertDatabaseCount('waitlist_entries', 0);
    }

    public function test_store_rejects_a_missing_or_past_start_date(): void
    {
        $this->actingAsTenantUser(role: UserRole::OWNER);
        $patient = Patient::factory()->create();

        $this->postJson('/api/v1/waitlist', [
            'patient_id' => $patient->id,
            'duration_minutes' => 30,
        ])->assertUnprocessable()->assertJsonValidationErrors(['date_from']);

        $this->postJson('/api/v1/waitlist', [
            'patient_id' => $patient->id,
            'duration_minutes' => 30,
            'date_from' => $this->clinicDate(-1),
        ])->assertUnprocessable()->assertJsonValidationErrors(['date_from']);

        $this->assertDatabaseCount('waitlist_entries', 0);
    }

    public function test_store_saves_a_date_range_and_time_window(): void
    {
        $this->actingAsTenantUser(role: UserRole::OWNER);
        $patient = Patient::factory()->create();

        $this->postJson('/api/v1/waitlist', [
            'patient_id' => $patient->id,
            'duration_minutes' => 30,
            'date_from' => $this->clinicDate(1),
            'date_to' => $this->clinicDate(5),
            'time_from' => '09:00',
            'time_to' => '15:00',
        ])->assertCreated()
            ->assertJsonPath('data.date_from', $this->clinicDate(1))
            ->assertJsonPath('data.date_to', $this->clinicDate(5))
            ->assertJsonPath('data.time_from', '09:00')
            ->assertJsonPath('data.time_to', '15:00');

        $this->postJson('/api/v1/waitlist', [
            'patient_id' => Patient::factory()->create()->id,
            'duration_minutes' => 30,
            'date_from' => $this->clinicDate(1),
        ])->assertCreated()
            ->assertJsonPath('data.date_to', null)
            ->assertJsonPath('data.time_from', null)
            ->assertJsonPath('data.time_to', null);
    }

    public function test_store_validates_the_date_range_and_time_window(): void
    {
        $this->actingAsTenantUser(role: UserRole::OWNER);
        $patient = Patient::factory()->create();
        $base = ['patient_id' => $patient->id, 'duration_minutes' => 30, 'date_from' => $this->clinicDate(2)];
        $template = TreatmentTemplate::query()->create([
            'name_ar' => 'كشف',
            'name_en' => 'Checkup',
            'category' => 'visit',
            'default_price' => 100,
            'estimated_duration_minutes' => 45,
            'is_active' => true,
        ]);

        $this->postJson('/api/v1/waitlist', [...$base, 'date_to' => $this->clinicDate(1)])
            ->assertUnprocessable()->assertJsonValidationErrors(['date_to']);

        $this->postJson('/api/v1/waitlist', [...$base, 'time_from' => '10:00'])
            ->assertUnprocessable()->assertJsonValidationErrors(['time_to']);

        $this->postJson('/api/v1/waitlist', [...$base, 'time_to' => '10:00'])
            ->assertUnprocessable()->assertJsonValidationErrors(['time_from']);

        $this->postJson('/api/v1/waitlist', [...$base, 'time_from' => '12:00', 'time_to' => '11:00'])
            ->assertUnprocessable()->assertJsonValidationErrors(['time_to']);

        $this->postJson('/api/v1/waitlist', [...$base, 'time_from' => '10:00', 'time_to' => '10:20'])
            ->assertUnprocessable()->assertJsonValidationErrors(['time_to']);

        $this->postJson('/api/v1/waitlist', [
            'patient_id' => $patient->id,
            'treatment_template_id' => $template->id,
            'date_from' => $this->clinicDate(2),
            'time_from' => '10:00',
            'time_to' => '10:30',
        ])->assertUnprocessable()->assertJsonValidationErrors(['time_to']);

        $this->assertDatabaseCount('waitlist_entries', 0);
    }

    public function test_update_checks_partial_fields_against_the_saved_entry(): void
    {
        $this->actingAsTenantUser(role: UserRole::OWNER);
        $entry = WaitlistEntry::factory()->create([
            'time_from' => '10:00',
            'time_to' => '11:00',
            'duration_minutes' => 30,
        ]);
        $otherPatient = Patient::factory()->create();

        $this->patchJson("/api/v1/waitlist/{$entry->id}", [
            'date_from' => $this->clinicDate(-1),
        ])->assertUnprocessable()->assertJsonValidationErrors(['date_from']);

        $this->patchJson("/api/v1/waitlist/{$entry->id}", [
            'duration_minutes' => 90,
        ])->assertUnprocessable()->assertJsonValidationErrors(['time_to']);

        $this->patchJson("/api/v1/waitlist/{$entry->id}", [
            'time_to' => '09:30',
        ])->assertUnprocessable()->assertJsonValidationErrors(['time_to']);

        $this->patchJson("/api/v1/waitlist/{$entry->id}", [
            'time_to' => null,
        ])->assertUnprocessable()->assertJsonValidationErrors(['time_to']);

        $this->patchJson("/api/v1/waitlist/{$entry->id}", [
            'time_from' => '10:30',
        ])->assertOk()->assertJsonPath('data.time_from', '10:30');

        $this->patchJson("/api/v1/waitlist/{$entry->id}", [
            'patient_id' => $otherPatient->id,
        ])->assertUnprocessable()->assertJsonValidationErrors(['patient_id']);

        $this->patchJson("/api/v1/waitlist/{$entry->id}", [
            'notes' => 'call first',
        ])->assertOk()->assertJsonPath('data.notes', 'call first');

        $this->patchJson("/api/v1/waitlist/{$entry->id}", [
            'date_from' => $this->clinicDate(1),
            'date_to' => $this->clinicDate(3),
            'time_from' => null,
            'time_to' => null,
        ])->assertOk()
            ->assertJsonPath('data.date_from', $this->clinicDate(1))
            ->assertJsonPath('data.date_to', $this->clinicDate(3))
            ->assertJsonPath('data.time_from', null)
            ->assertJsonPath('data.time_to', null);

        $this->assertSame($entry->patient_id, $entry->fresh()->patient_id);
    }

    public function test_null_service_without_duration_is_rejected(): void
    {
        $this->actingAsTenantUser(role: UserRole::OWNER);
        $patient = Patient::factory()->create();

        $this->postJson('/api/v1/waitlist', [
            'patient_id' => $patient->id,
            'treatment_template_id' => null,
        ])->assertUnprocessable()->assertJsonValidationErrors(['duration_minutes']);

        $this->assertDatabaseCount('waitlist_entries', 0);
    }

    public function test_omitted_duration_is_taken_from_the_service(): void
    {
        $this->actingAsTenantUser(role: UserRole::OWNER);
        $patient = Patient::factory()->create();
        $template = TreatmentTemplate::query()->create([
            'name_ar' => 'كشف',
            'name_en' => 'Checkup',
            'category' => 'visit',
            'default_price' => 100,
            'estimated_duration_minutes' => 45,
            'is_active' => true,
        ]);

        $this->postJson('/api/v1/waitlist', [
            'patient_id' => $patient->id,
            'treatment_template_id' => $template->id,
            ...$this->futureSlot(),
        ])->assertCreated()
            ->assertJsonPath('data.duration_minutes', 45)
            ->assertJsonPath('data.patient.age', $patient->date_of_birth->age);
    }

    public function test_a_booked_entry_cannot_be_updated_or_removed_and_a_waiting_entry_is_kept_when_removed(): void
    {
        $this->actingAsTenantUser(role: UserRole::OWNER);
        $waiting = WaitlistEntry::factory()->create();
        $booked = WaitlistEntry::factory()->create(['status' => WaitlistStatus::BOOKED]);

        $this->patchJson("/api/v1/waitlist/{$booked->id}", ['notes' => 'later'])
            ->assertUnprocessable()
            ->assertJsonValidationErrors(['status']);

        $this->deleteJson("/api/v1/waitlist/{$booked->id}")
            ->assertUnprocessable()
            ->assertJsonValidationErrors(['status']);

        $this->assertSame(WaitlistStatus::BOOKED, $booked->fresh()->status);

        $this->deleteJson("/api/v1/waitlist/{$waiting->id}")
            ->assertOk()
            ->assertJsonPath('data.status', 'removed');

        $this->assertDatabaseHas('waitlist_entries', [
            'id' => $waiting->id,
            'status' => WaitlistStatus::REMOVED->value,
        ]);
    }

    private function assertWaitlistForbidden(string $entryId): void
    {
        $this->getJson('/api/v1/waitlist')->assertForbidden();
        $this->postJson('/api/v1/waitlist', [])->assertForbidden();
        $this->getJson('/api/v1/waitlist/matches')->assertForbidden();
        $this->patchJson("/api/v1/waitlist/{$entryId}", [])->assertForbidden();
        $this->deleteJson("/api/v1/waitlist/{$entryId}")->assertForbidden();
        $this->postJson("/api/v1/waitlist/{$entryId}/book", [])->assertForbidden();
    }

    /**
     * @return array{date_from: string}
     */
    private function futureSlot(): array
    {
        return ['date_from' => $this->clinicDate(1)];
    }

    private function clinicDate(int $days): string
    {
        return now()->timezone((string) config('clinic.timezone'))->addDays($days)->toDateString();
    }
}
