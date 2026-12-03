<?php

namespace Tests\Feature\Medicines;

use App\Enums\AuditAction;
use App\Enums\UserRole;
use App\Models\AuditLog;
use App\Models\Medicine;
use App\Models\Tenant;
use App\Support\Roles\ClinicPermissionCatalog;
use App\Support\Tenancy\CurrentTenant;
use Laravel\Sanctum\Sanctum;
use Tests\TestCase;

class MedicineTest extends TestCase
{
    public function test_prescription_permission_keys_match_the_role_matrix(): void
    {
        $expected = [
            'prescription:view' => ['owner' => true, 'doctor' => true, 'receptionist' => true],
            'prescription:write' => ['owner' => true, 'doctor' => true, 'receptionist' => false],
            'medicine:manage' => ['owner' => true, 'doctor' => true, 'receptionist' => false],
        ];

        foreach ($expected as $key => $roles) {
            $this->assertArrayHasKey($key, ClinicPermissionCatalog::labels());

            foreach ($roles as $role => $allowed) {
                $this->assertSame($allowed, ClinicPermissionCatalog::baseline()[$role][$key], $role.' baseline '.$key);
                $this->assertSame($allowed, ClinicPermissionCatalog::matrix()[$role][$key], $role.' matrix '.$key);
            }
        }
    }

    public function test_another_clinics_medicine_is_not_visible_or_editable(): void
    {
        $tenantB = Tenant::factory()->create();
        app(CurrentTenant::class)->set($tenantB->id);
        $medicine = Medicine::factory()->create(['name' => 'Secret drug']);

        $this->actingAsTenantUser();

        $ids = collect($this->getJson('/api/v1/medicines')->assertOk()->json('data.items'))->pluck('id');
        $this->assertFalse($ids->contains($medicine->id));

        $this->putJson('/api/v1/medicines/'.$medicine->id, [
            'name' => 'Hijacked',
        ])->assertNotFound();

        $this->patchJson('/api/v1/medicines/'.$medicine->id.'/deactivate')->assertNotFound();
        $this->patchJson('/api/v1/medicines/'.$medicine->id.'/restore')->assertNotFound();

        $fresh = Medicine::withoutGlobalScope('tenant')->findOrFail($medicine->id);
        $this->assertSame('Secret drug', $fresh->name);
        $this->assertTrue($fresh->is_active);

        $this->postJson('/api/v1/medicines', [
            'name' => 'Secret drug',
        ])->assertCreated();
    }

    public function test_name_is_required_unique_per_clinic_and_trimmed(): void
    {
        $this->actingAsTenantUser();

        $this->postJson('/api/v1/medicines', [])
            ->assertUnprocessable()
            ->assertJsonValidationErrors(['name']);

        $this->postJson('/api/v1/medicines', [
            'name' => str_repeat('a', 256),
        ])->assertUnprocessable()
            ->assertJsonValidationErrors(['name']);

        $this->postJson('/api/v1/medicines', [
            'name' => 'Amoxicillin',
            'default_dose' => str_repeat('d', 256),
        ])->assertUnprocessable()
            ->assertJsonValidationErrors(['default_dose']);

        $id = $this->postJson('/api/v1/medicines', [
            'name' => '  Amoxicillin  ',
            'default_dose' => '  ',
            'default_frequency' => '3 times a day',
            'default_duration' => '5 days',
            'default_instructions' => 'After food',
        ])->assertCreated()
            ->assertJsonPath('data.name', 'Amoxicillin')
            ->assertJsonPath('data.default_dose', null)
            ->assertJsonPath('data.default_frequency', '3 times a day')
            ->assertJsonPath('data.is_active', true)
            ->json('data.id');

        $this->postJson('/api/v1/medicines', [
            'name' => 'Amoxicillin',
        ])->assertUnprocessable()
            ->assertJsonValidationErrors(['name']);

        $other = $this->postJson('/api/v1/medicines', [
            'name' => 'Ibuprofen',
        ])->assertCreated()->json('data.id');

        $this->putJson('/api/v1/medicines/'.$other, [
            'name' => 'Amoxicillin',
        ])->assertUnprocessable()
            ->assertJsonValidationErrors(['name']);

        $this->putJson('/api/v1/medicines/'.$id, [
            'name' => 'Amoxicillin',
            'default_dose' => '500 mg',
        ])->assertOk()
            ->assertJsonPath('data.name', 'Amoxicillin')
            ->assertJsonPath('data.default_dose', '500 mg');
    }

    public function test_adding_a_deactivated_name_reactivates_it_and_updates_defaults(): void
    {
        $this->actingAsTenantUser();

        $id = $this->postJson('/api/v1/medicines', [
            'name' => 'Amoxicillin',
            'default_dose' => '250 mg',
            'default_frequency' => 'twice a day',
        ])->assertCreated()->json('data.id');

        $this->patchJson('/api/v1/medicines/'.$id.'/deactivate')->assertOk()
            ->assertJsonPath('data.is_active', false);

        $this->postJson('/api/v1/medicines', [
            'name' => 'Amoxicillin',
            'default_dose' => '500 mg',
            'default_frequency' => '3 times a day',
            'default_duration' => '7 days',
            'default_instructions' => 'After food',
        ])->assertOk()
            ->assertJsonPath('data.id', $id)
            ->assertJsonPath('data.is_active', true)
            ->assertJsonPath('data.default_dose', '500 mg')
            ->assertJsonPath('data.default_frequency', '3 times a day')
            ->assertJsonPath('data.default_duration', '7 days')
            ->assertJsonPath('data.default_instructions', 'After food');

        $this->assertSame(1, Medicine::query()->where('name', 'Amoxicillin')->count());
    }

    public function test_deactivate_and_restore_keep_the_row(): void
    {
        $this->actingAsTenantUser();

        $id = $this->postJson('/api/v1/medicines', [
            'name' => 'Metronidazole',
        ])->assertCreated()->json('data.id');

        $this->patchJson('/api/v1/medicines/'.$id.'/deactivate')->assertOk()
            ->assertJsonPath('data.is_active', false);

        $activeIds = collect($this->getJson('/api/v1/medicines')->assertOk()->json('data.items'))->pluck('id');
        $this->assertFalse($activeIds->contains($id));

        $this->patchJson('/api/v1/medicines/'.$id.'/restore')->assertOk()
            ->assertJsonPath('data.id', $id)
            ->assertJsonPath('data.is_active', true);

        $this->assertNotNull(Medicine::query()->find($id));
    }

    public function test_search_matches_the_name_and_is_active_filters_the_list(): void
    {
        $this->actingAsTenantUser();

        $amox = $this->postJson('/api/v1/medicines', [
            'name' => 'Amoxicillin',
        ])->assertCreated()->json('data.id');

        $ibu = $this->postJson('/api/v1/medicines', [
            'name' => 'Ibuprofen',
        ])->assertCreated()->json('data.id');

        $this->patchJson('/api/v1/medicines/'.$ibu.'/deactivate')->assertOk();

        $active = collect($this->getJson('/api/v1/medicines')->assertOk()->json('data.items'))->pluck('id');
        $this->assertTrue($active->contains($amox));
        $this->assertFalse($active->contains($ibu));
        $this->assertSame(1, $this->getJson('/api/v1/medicines')->json('data.meta.total'));

        $found = collect($this->getJson('/api/v1/medicines?search=amox')->assertOk()->json('data.items'))->pluck('name');
        $this->assertSame(['Amoxicillin'], $found->all());

        $this->getJson('/api/v1/medicines?search='.urlencode('%amox'))
            ->assertOk()
            ->assertJsonPath('data.meta.total', 0);

        $inactive = collect($this->getJson('/api/v1/medicines?is_active=0')->assertOk()->json('data.items'))->pluck('id');
        $this->assertSame([$ibu], $inactive->all());

        $stillActive = collect($this->getJson('/api/v1/medicines?is_active=1')->assertOk()->json('data.items'))->pluck('id');
        $this->assertTrue($stillActive->contains($amox));
        $this->assertFalse($stillActive->contains($ibu));
    }

    public function test_permission_matrix_follows_clinic_role_overrides(): void
    {
        $tenant = Tenant::factory()->create();

        $this->actingAsTenantUser($tenant, UserRole::RECEPTIONIST);
        $this->getJson('/api/v1/medicines')->assertOk();
        $this->postJson('/api/v1/medicines', ['name' => 'Denied'])->assertForbidden();

        $doctor = $this->actingAsTenantUser($tenant, UserRole::DOCTOR);
        $id = $this->postJson('/api/v1/medicines', [
            'name' => 'Amoxicillin',
        ])->assertCreated()->json('data.id');

        $this->putJson('/api/v1/medicines/'.$id, [
            'default_dose' => '500 mg',
        ])->assertOk();

        $this->patchJson('/api/v1/medicines/'.$id.'/deactivate')->assertOk();
        $this->patchJson('/api/v1/medicines/'.$id.'/restore')->assertOk();

        $this->actingAsTenantUser($tenant, UserRole::RECEPTIONIST);
        $this->putJson('/api/v1/medicines/'.$id, ['default_dose' => '1 g'])->assertForbidden();
        $this->patchJson('/api/v1/medicines/'.$id.'/deactivate')->assertForbidden();
        $this->patchJson('/api/v1/medicines/'.$id.'/restore')->assertForbidden();

        $this->actingAsTenantUser($tenant, UserRole::OWNER);
        $doctorPermissions = ClinicPermissionCatalog::baseline()['doctor'];
        $doctorPermissions['medicine:manage'] = false;
        $this->putJson('/api/v1/role-permissions/doctor', [
            'permissions' => $doctorPermissions,
        ])->assertOk();

        Sanctum::actingAs($doctor);
        app(CurrentTenant::class)->set($tenant->id);

        $this->getJson('/api/v1/medicines')->assertOk();
        $this->postJson('/api/v1/medicines', ['name' => 'After revoke'])->assertForbidden();
        $this->putJson('/api/v1/medicines/'.$id, ['default_dose' => '1 g'])->assertForbidden();

        $this->actingAsTenantUser($tenant, UserRole::OWNER);
        $doctorPermissions['prescription:view'] = false;
        $doctorPermissions['medicine:manage'] = true;
        $this->putJson('/api/v1/role-permissions/doctor', [
            'permissions' => $doctorPermissions,
        ])->assertOk();

        Sanctum::actingAs($doctor);
        app(CurrentTenant::class)->set($tenant->id);

        $this->getJson('/api/v1/medicines')->assertOk();
        $this->postJson('/api/v1/medicines', ['name' => 'Manage without view'])->assertCreated();

        $receptionist = $this->actingAsTenantUser($tenant, UserRole::RECEPTIONIST);
        $this->actingAsTenantUser($tenant, UserRole::OWNER);
        $receptionistPermissions = ClinicPermissionCatalog::baseline()['receptionist'];
        $receptionistPermissions['prescription:view'] = false;
        $this->putJson('/api/v1/role-permissions/receptionist', [
            'permissions' => $receptionistPermissions,
        ])->assertOk();

        Sanctum::actingAs($receptionist);
        app(CurrentTenant::class)->set($tenant->id);
        $this->getJson('/api/v1/medicines')->assertForbidden();

        $this->actingAsTenantUser($tenant, UserRole::OWNER);
        $receptionistPermissions['medicine:manage'] = true;
        $this->putJson('/api/v1/role-permissions/receptionist', [
            'permissions' => $receptionistPermissions,
        ])->assertOk();

        Sanctum::actingAs($receptionist);
        app(CurrentTenant::class)->set($tenant->id);
        $this->getJson('/api/v1/medicines')->assertOk();
        $this->postJson('/api/v1/medicines', ['name' => 'Granted'])->assertCreated();
        $this->patchJson('/api/v1/medicines/'.$id.'/deactivate')->assertOk()
            ->assertJsonPath('data.is_active', false);
    }

    public function test_create_and_update_write_an_audit_log(): void
    {
        $user = $this->actingAsTenantUser();

        $id = $this->postJson('/api/v1/medicines', [
            'name' => 'Amoxicillin',
            'default_dose' => '250 mg',
        ])->assertCreated()->json('data.id');

        $created = AuditLog::query()
            ->where('auditable_type', (new Medicine)->getMorphClass())
            ->where('auditable_id', $id)
            ->where('action', AuditAction::CREATED)
            ->first();

        $this->assertNotNull($created);
        $this->assertSame($user->id, $created->user_id);
        $this->assertSame('Amoxicillin', $created->new_values['name']);
        $this->assertNull($created->old_values);

        $this->putJson('/api/v1/medicines/'.$id, [
            'name' => 'Amoxicillin 500',
            'default_dose' => '500 mg',
        ])->assertOk();

        $updated = AuditLog::query()
            ->where('auditable_id', $id)
            ->where('action', AuditAction::UPDATED)
            ->first();

        $this->assertNotNull($updated);
        $this->assertSame($user->id, $updated->user_id);
        $this->assertSame('Amoxicillin', $updated->old_values['name']);
        $this->assertSame('Amoxicillin 500', $updated->new_values['name']);
        $this->assertSame('250 mg', $updated->old_values['default_dose']);
        $this->assertSame('500 mg', $updated->new_values['default_dose']);
    }
}
