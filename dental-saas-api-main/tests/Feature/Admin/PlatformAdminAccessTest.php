<?php

namespace Tests\Feature\Admin;

use App\Models\AdminAuditLog;
use App\Models\Tenant;
use App\Models\User;
use App\Support\Roles\ClinicPermissionCatalog;
use App\Support\Tenancy\CurrentTenant;
use Illuminate\Support\Str;
use Laravel\Sanctum\Sanctum;
use PHPUnit\Framework\Attributes\DataProvider;
use Tests\TestCase;

class PlatformAdminAccessTest extends TestCase
{
    use PlatformAdminHelpers;

    public function test_admin_can_view_the_dashboard_and_clinic_directory(): void
    {
        $this->actingAsPlatformAdmin();
        $clinic = Tenant::factory()->create(['name' => 'North Clinic']);
        $this->makeClinicUser($clinic, 'owner');

        $this->getJson('/admin/dashboard')
            ->assertOk()
            ->assertJsonPath('data.clinics.total', 1)
            ->assertJsonPath('data.users.total', 1);

        $this->getJson('/admin/clinics')
            ->assertOk()
            ->assertJsonPath('data.meta.total', 1)
            ->assertJsonPath('data.items.0.name', 'North Clinic');
    }

    #[DataProvider('clinicRoles')]
    public function test_clinic_roles_cannot_access_admin_endpoints(string $role): void
    {
        $clinic = Tenant::factory()->create();
        $other = Tenant::factory()->create();
        $actor = $this->makeClinicUser($clinic, $role);
        $stranger = $this->makeClinicUser($other, 'doctor');
        Sanctum::actingAs($actor, ['*']);

        $this->getJson('/admin/dashboard')->assertForbidden();
        $this->getJson('/admin/clinics')->assertForbidden();
        $this->getJson('/admin/clinics/'.$other->id)->assertForbidden();
        $this->getJson('/admin/users')->assertForbidden();
        $this->getJson('/admin/users/'.$stranger->id)->assertForbidden();
        $this->getJson('/admin/memberships')->assertForbidden();
        $this->getJson('/admin/roles')->assertForbidden();
        $this->getJson('/admin/audit-logs')->assertForbidden();
        $this->postJson('/admin/clinics/'.$other->id.'/suspend')->assertForbidden();
        $this->postJson('/admin/users/'.$stranger->id.'/deactivate')->assertForbidden();

        $this->assertSame(0, AdminAuditLog::query()->count());
    }

    public function test_unauthenticated_requests_are_rejected(): void
    {
        $this->getJson('/admin/clinics')->assertUnauthorized();
        $this->getJson('/admin/audit-logs')->assertUnauthorized();
    }

    public function test_admin_queries_ignore_a_previously_selected_clinic(): void
    {
        $this->actingAsPlatformAdmin();
        $clinicA = Tenant::factory()->create();
        $clinicB = Tenant::factory()->create();
        $userA = $this->makeClinicUser($clinicA, 'owner');
        $userB = $this->makeClinicUser($clinicB, 'doctor');
        app(CurrentTenant::class)->set($clinicA->id);

        $response = $this->getJson('/admin/users')->assertOk();
        $emails = collect($response->json('data.items'))->pluck('email');

        $this->assertTrue($emails->contains($userA->email));
        $this->assertTrue($emails->contains($userB->email));
        $this->assertNull(app(CurrentTenant::class)->id());
    }

    public function test_invalid_and_missing_ids_do_not_reveal_other_clinics(): void
    {
        $this->actingAsPlatformAdmin();
        Tenant::factory()->create();

        $this->getJson('/admin/clinics/'.Str::uuid())->assertNotFound();
        $this->postJson('/admin/clinics/not-a-uuid/suspend')->assertNotFound();
        $this->getJson('/admin/users/'.Str::uuid())->assertNotFound();
        $this->patchJson('/admin/memberships/'.Str::uuid(), ['role' => 'doctor'])->assertNotFound();
    }

    public function test_roles_are_readable_and_not_editable(): void
    {
        $this->actingAsPlatformAdmin();

        $this->getJson('/admin/roles')
            ->assertOk()
            ->assertJsonPath('data.editable', false)
            ->assertJsonPath('data.roles.0.name', 'owner');

        $this->getJson('/admin/roles/doctor')
            ->assertOk()
            ->assertJsonPath('data.role.permissions.staff:create', false)
            ->assertJsonPath('data.role.permissions.patient:view', true);

        $this->postJson('/admin/roles', ['name' => 'superuser'])->assertStatus(405);
        $this->putJson('/admin/roles/owner', ['permissions' => []])->assertStatus(405);
    }

    public function test_the_admin_panel_shows_the_access_the_api_enforces(): void
    {
        $this->actingAsPlatformAdmin();

        // These three used to show as granted while the API refused them.
        $this->getJson('/admin/roles/doctor')
            ->assertOk()
            ->assertJsonPath('data.role.permissions.appointment:delete', false);
        $this->getJson('/admin/roles/receptionist')
            ->assertOk()
            ->assertJsonPath('data.role.permissions.appointment:delete', false)
            ->assertJsonPath('data.role.permissions.toothRecord:view', false);

        foreach (ClinicPermissionCatalog::baseline() as $role => $permissions) {
            $this->getJson('/admin/roles/'.$role)
                ->assertOk()
                ->assertJsonPath('data.role.permissions', $permissions);
        }
    }

    /**
     * @return array<string, array{0: string}>
     */
    public static function clinicRoles(): array
    {
        return [
            'owner' => ['owner'],
            'doctor' => ['doctor'],
            'receptionist' => ['receptionist'],
        ];
    }

    public function test_admin_activates_a_user_once_and_revokes_their_sessions(): void
    {
        $this->actingAsPlatformAdmin();
        $clinic = Tenant::factory()->create();
        $doctor = $this->makeClinicUser($clinic, 'doctor');
        User::query()->withoutGlobalScope('tenant')->whereKey($doctor->id)->update(['is_active' => false]);

        $this->postJson('/admin/users/'.$doctor->id.'/activate')
            ->assertOk()
            ->assertJsonPath('data.is_active', true);
        $this->postJson('/admin/users/'.$doctor->id.'/activate')
            ->assertOk()
            ->assertJsonPath('data.is_active', true);

        $this->assertTrue(User::query()->withoutGlobalScope('tenant')->findOrFail($doctor->id)->is_active);
        $this->assertSame(1, AdminAuditLog::query()
            ->where('action', 'user.activated')
            ->where('target_id', $doctor->id)
            ->count());

        $doctor->createToken('web');
        $doctor->createToken('mobile');

        $this->postJson('/admin/users/'.$doctor->id.'/revoke-sessions')
            ->assertOk()
            ->assertJsonPath('data.id', $doctor->id);

        $this->assertSame(0, $doctor->tokens()->count());
        $this->assertSame(1, AdminAuditLog::query()
            ->where('action', 'user.sessions_revoked')
            ->where('target_id', $doctor->id)
            ->count());

        $missing = (string) Str::uuid();
        $this->postJson('/admin/users/'.$missing.'/activate')->assertNotFound();
        $this->postJson('/admin/users/'.$missing.'/revoke-sessions')->assertNotFound();
    }

    public function test_admin_user_list_filters_by_active_state_and_clinic(): void
    {
        $this->actingAsPlatformAdmin();
        $clinicA = Tenant::factory()->create();
        $clinicB = Tenant::factory()->create();
        $ownerA = $this->makeClinicUser($clinicA, 'owner');
        $doctorA = $this->makeClinicUser($clinicA, 'doctor');
        $this->makeClinicUser($clinicB, 'owner');
        User::query()->withoutGlobalScope('tenant')->whereKey($doctorA->id)->update(['is_active' => false]);

        $inactive = $this->getJson('/admin/users?is_active=0')->assertOk()->json('data.items');
        $this->assertSame([$doctorA->id], collect($inactive)->pluck('id')->all());

        $inClinicA = $this->getJson('/admin/users?clinic_id='.$clinicA->id)->assertOk()->json('data.items');
        $this->assertEqualsCanonicalizing([$ownerA->id, $doctorA->id], collect($inClinicA)->pluck('id')->all());
    }
}
