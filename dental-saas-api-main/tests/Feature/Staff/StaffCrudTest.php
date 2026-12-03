<?php

namespace Tests\Feature\Staff;

use App\Enums\AuditAction;
use App\Enums\UserRole;
use App\Models\AuditLog;
use App\Models\ClinicMember;
use App\Models\Role;
use App\Models\Tenant;
use App\Models\User;
use App\Support\Tenancy\CurrentTenant;
use App\Support\WorkingDay;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Facades\DB;
use Laravel\Sanctum\Sanctum;
use Tests\TestCase;

class StaffCrudTest extends TestCase
{
    use RefreshDatabase;

    private Tenant $tenant;

    private User $owner;

    protected function setUp(): void
    {
        parent::setUp();

        $this->tenant = Tenant::factory()->create();
        app(CurrentTenant::class)->set($this->tenant->id);

        $this->owner = User::factory()->owner()->for($this->tenant)->create();
    }

    // ── index() ──────────────────────────────────────────

    public function test_owner_can_list_staff(): void
    {
        User::factory()->doctor()->for($this->tenant)->create();
        User::factory()->receptionist()->for($this->tenant)->create();

        Sanctum::actingAs($this->owner, ['*']);

        $response = $this->getJson('/api/v1/staff');

        $response->assertOk()
            ->assertJsonCount(2, 'data.items');
    }

    public function test_staff_list_excludes_the_owner(): void
    {
        User::factory()->doctor()->for($this->tenant)->create();

        Sanctum::actingAs($this->owner, ['*']);

        $response = $this->getJson('/api/v1/staff');

        $response->assertOk()->assertJsonCount(1, 'data.items');
        $this->assertFalse(
            collect($response->json('data.items'))->contains('id', $this->owner->id)
        );
    }

    public function test_doctor_cannot_list_staff(): void
    {
        $doctor = User::factory()->doctor()->for($this->tenant)->create();

        Sanctum::actingAs($doctor, ['*']);

        $this->getJson('/api/v1/staff')->assertForbidden();
    }

    public function test_receptionist_cannot_list_staff(): void
    {
        $receptionist = User::factory()->receptionist()->for($this->tenant)->create();

        Sanctum::actingAs($receptionist, ['*']);

        $this->getJson('/api/v1/staff')->assertForbidden();
    }

    // ── store() ──────────────────────────────────────────

    public function test_owner_can_create_a_doctor(): void
    {
        Sanctum::actingAs($this->owner, ['*']);

        $response = $this->postJson('/api/v1/staff', [
            'name' => 'Dr. Test',
            'email' => 'doctor@example.com',
            'password' => 'password123',
            'role' => UserRole::DOCTOR->value,
        ]);

        $response->assertCreated()
            ->assertJsonPath('data.role', UserRole::DOCTOR->value);

        $this->assertDatabaseHas('users', [
            'email' => 'doctor@example.com',
            'tenant_id' => $this->tenant->id,
        ]);
    }

    public function test_creating_a_doctor_with_working_days_persists_them(): void
    {
        Sanctum::actingAs($this->owner, ['*']);

        $this->postJson('/api/v1/staff', [
            'name' => 'Dr. Schedule',
            'email' => 'schedule@example.com',
            'password' => 'password123',
            'role' => UserRole::DOCTOR->value,
            'working_days' => ['saturday', 'monday'],
        ])->assertCreated();

        $user = User::query()->where('email', 'schedule@example.com')->first();

        $this->assertSame(['saturday', 'monday'], $user->working_days);
    }

    public function test_working_days_submitted_for_a_receptionist_are_ignored(): void
    {
        Sanctum::actingAs($this->owner, ['*']);

        $this->postJson('/api/v1/staff', [
            'name' => 'Front Desk',
            'email' => 'reception@example.com',
            'password' => 'password123',
            'role' => UserRole::RECEPTIONIST->value,
            'working_days' => ['saturday', 'monday'],
        ])->assertCreated();

        $user = User::query()->where('email', 'reception@example.com')->first();

        $this->assertNull($user->working_days);
    }

    public function test_creating_a_doctor_with_empty_working_days_array_fails_validation(): void
    {
        Sanctum::actingAs($this->owner, ['*']);

        $this->postJson('/api/v1/staff', [
            'name' => 'Dr. Empty Schedule',
            'email' => 'empty-schedule@example.com',
            'password' => 'password123',
            'role' => UserRole::DOCTOR->value,
            'working_days' => [],
        ])->assertUnprocessable()->assertJsonValidationErrors('working_days');
    }

    public function test_creating_a_doctor_with_null_working_days_succeeds(): void
    {
        Sanctum::actingAs($this->owner, ['*']);

        $this->postJson('/api/v1/staff', [
            'name' => 'Dr. Null Schedule',
            'email' => 'null-schedule@example.com',
            'password' => 'password123',
            'role' => UserRole::DOCTOR->value,
            'working_days' => null,
        ])->assertCreated();

        $user = User::query()->where('email', 'null-schedule@example.com')->first();

        $this->assertNull($user->working_days);
    }

    public function test_assistant_role_is_rejected(): void
    {
        Sanctum::actingAs($this->owner, ['*']);

        $this->postJson('/api/v1/staff', [
            'name' => 'Clinic Assistant',
            'email' => 'assistant@example.com',
            'password' => 'password123',
            'role' => 'assistant',
        ])->assertUnprocessable()
            ->assertJsonValidationErrors(['role']);

        $this->assertDatabaseMissing('users', ['email' => 'assistant@example.com']);
    }

    public function test_cannot_create_an_owner_via_staff_endpoint(): void
    {
        Sanctum::actingAs($this->owner, ['*']);

        $response = $this->postJson('/api/v1/staff', [
            'name' => 'Fake Owner',
            'email' => 'fakeowner@example.com',
            'password' => 'password123',
            'role' => UserRole::OWNER->value,
        ]);

        $response->assertUnprocessable()->assertJsonValidationErrors('role');
    }

    public function test_store_fails_with_duplicate_email(): void
    {
        User::factory()->doctor()->for($this->tenant)->create(['email' => 'taken@example.com']);

        Sanctum::actingAs($this->owner, ['*']);

        $response = $this->postJson('/api/v1/staff', [
            'name' => 'Dr. Duplicate',
            'email' => 'taken@example.com',
            'password' => 'password123',
            'role' => UserRole::DOCTOR->value,
        ]);

        $response->assertUnprocessable()->assertJsonValidationErrors('email');
    }

    public function test_non_owner_cannot_create_staff(): void
    {
        $doctor = User::factory()->doctor()->for($this->tenant)->create();

        Sanctum::actingAs($doctor, ['*']);

        $this->postJson('/api/v1/staff', [
            'name' => 'Dr. New',
            'email' => 'new@example.com',
            'password' => 'password123',
            'role' => UserRole::DOCTOR->value,
        ])->assertForbidden();
    }

    // ── update() ─────────────────────────────────────────

    public function test_owner_can_update_a_staff_member(): void
    {
        $doctor = User::factory()->doctor()->for($this->tenant)->create();

        Sanctum::actingAs($this->owner, ['*']);

        $response = $this->putJson("/api/v1/staff/{$doctor->id}", [
            'name' => 'Updated Name',
        ]);

        $response->assertOk()->assertJsonPath('data.name', 'Updated Name');
    }

    public function test_updating_a_doctor_with_empty_working_days_array_fails_validation(): void
    {
        $doctor = User::factory()->doctor()->for($this->tenant)->create([
            'working_days' => [WorkingDay::MONDAY],
        ]);

        Sanctum::actingAs($this->owner, ['*']);

        $this->putJson("/api/v1/staff/{$doctor->id}", [
            'working_days' => [],
        ])->assertUnprocessable()->assertJsonValidationErrors('working_days');

        $this->assertSame([WorkingDay::MONDAY], $doctor->fresh()->working_days);
    }

    public function test_updating_a_doctor_with_working_days_persists_them(): void
    {
        $doctor = User::factory()->doctor()->for($this->tenant)->create([
            'working_days' => [WorkingDay::MONDAY],
        ]);

        Sanctum::actingAs($this->owner, ['*']);

        $this->putJson("/api/v1/staff/{$doctor->id}", [
            'working_days' => [WorkingDay::TUESDAY],
        ])->assertOk();

        $this->assertSame([WorkingDay::TUESDAY], $doctor->fresh()->working_days);
    }

    public function test_updating_a_doctor_with_null_working_days_clears_schedule(): void
    {
        $doctor = User::factory()->doctor()->for($this->tenant)->create([
            'working_days' => [WorkingDay::MONDAY],
        ]);

        Sanctum::actingAs($this->owner, ['*']);

        $this->putJson("/api/v1/staff/{$doctor->id}", [
            'working_days' => null,
        ])->assertOk();

        $this->assertNull($doctor->fresh()->working_days);
    }

    public function test_owner_cannot_update_another_owner_via_staff_endpoint(): void
    {
        $otherOwner = User::factory()->owner()->for($this->tenant)->create();

        Sanctum::actingAs($this->owner, ['*']);

        $this->putJson("/api/v1/staff/{$otherOwner->id}", [
            'name' => 'Hijacked',
        ])->assertForbidden();
    }

    public function test_owner_cannot_update_staff_from_another_tenant(): void
    {
        $otherTenant = Tenant::factory()->create();

        app(CurrentTenant::class)->set($otherTenant->id);
        $otherDoctor = User::factory()->doctor()->for($otherTenant)->create();
        app(CurrentTenant::class)->set($this->tenant->id);

        Sanctum::actingAs($this->owner, ['*']);

        $this->putJson("/api/v1/staff/{$otherDoctor->id}", [
            'name' => 'Cross Tenant Update',
        ])->assertNotFound();
    }
    // toggleActive()

    public function test_owner_can_toggle_staff_active_status(): void
    {
        $doctor = User::factory()->doctor()->for($this->tenant)->create(['is_active' => true]);

        Sanctum::actingAs($this->owner, ['*']);

        $response = $this->patchJson("/api/v1/staff/{$doctor->id}/toggle-active");

        $response->assertOk()->assertJsonPath('data.is_active', false);
        $this->assertFalse($doctor->fresh()->is_active);

        $log = AuditLog::query()
            ->where('action', AuditAction::STAFF_ACTIVE_STATUS_CHANGED)
            ->where('auditable_id', $doctor->id)
            ->first();

        $this->assertNotNull($log);
        $this->assertSame($this->owner->id, $log->user_id);
        $this->assertTrue($log->old_values['is_active']);
        $this->assertFalse($log->new_values['is_active']);
    }

    public function test_owner_cannot_deactivate_themselves(): void
    {
        Sanctum::actingAs($this->owner, ['*']);

        $this->patchJson("/api/v1/staff/{$this->owner->id}/toggle-active")
            ->assertUnprocessable()
            ->assertJsonValidationErrors('is_active');

        $this->assertTrue($this->owner->fresh()->is_active);
        $this->assertDatabaseMissing('audit_logs', [
            'action' => AuditAction::STAFF_ACTIVE_STATUS_CHANGED->value,
            'auditable_id' => $this->owner->id,
        ]);
    }

    public function test_owner_role_change_is_audited(): void
    {
        $doctor = User::factory()->doctor()->for($this->tenant)->create();

        Sanctum::actingAs($this->owner, ['*']);

        $this->putJson("/api/v1/staff/{$doctor->id}", [
            'role' => UserRole::RECEPTIONIST->value,
        ])->assertOk()->assertJsonPath('data.role', UserRole::RECEPTIONIST->value);

        $log = AuditLog::query()
            ->where('action', AuditAction::STAFF_ROLE_CHANGED)
            ->where('auditable_id', $doctor->id)
            ->first();

        $this->assertNotNull($log);
        $this->assertSame($this->owner->id, $log->user_id);
        $this->assertSame(UserRole::DOCTOR->value, $log->old_values['role']);
        $this->assertSame(UserRole::RECEPTIONIST->value, $log->new_values['role']);
    }

    public function test_owner_cannot_toggle_another_owner_active_status(): void
    {
        $otherOwner = User::factory()->owner()->for($this->tenant)->create();

        Sanctum::actingAs($this->owner, ['*']);

        $this->patchJson("/api/v1/staff/{$otherOwner->id}/toggle-active")->assertForbidden();
    }

    public function test_owner_changing_staff_password_signs_the_staff_member_out(): void
    {
        $doctor = User::factory()->doctor()->for($this->tenant)->create();
        $doctor->createToken('web');

        Sanctum::actingAs($this->owner, ['*']);

        $this->putJson("/api/v1/staff/{$doctor->id}", [
            'password' => 'new-secret-password-123',
        ])->assertOk();

        $this->assertDatabaseMissing('personal_access_tokens', ['tokenable_id' => $doctor->id]);
    }

    public function test_updating_staff_without_password_keeps_their_sessions(): void
    {
        $doctor = User::factory()->doctor()->for($this->tenant)->create();
        $doctor->createToken('web');

        Sanctum::actingAs($this->owner, ['*']);

        $this->putJson("/api/v1/staff/{$doctor->id}", [
            'name' => 'Renamed',
        ])->assertOk();

        $this->assertDatabaseHas('personal_access_tokens', ['tokenable_id' => $doctor->id]);
    }

    public function test_staff_list_filters_by_inactive_status_with_zero(): void
    {
        User::factory()->doctor()->for($this->tenant)->create();
        $inactive = User::factory()->receptionist()->for($this->tenant)->create(['is_active' => false]);

        Sanctum::actingAs($this->owner, ['*']);

        $this->getJson('/api/v1/staff?is_active=0')
            ->assertOk()
            ->assertJsonCount(1, 'data.items')
            ->assertJsonPath('data.items.0.id', $inactive->id);

        $this->getJson('/api/v1/staff?is_active=1')
            ->assertOk()
            ->assertJsonCount(1, 'data.items');
    }

    public function test_staff_search_ignores_letter_case(): void
    {
        $doctor = User::factory()->doctor()->for($this->tenant)->create(['name' => 'Ahmed Ali']);
        User::factory()->receptionist()->for($this->tenant)->create(['name' => 'Mona Samir']);

        Sanctum::actingAs($this->owner, ['*']);

        $this->getJson('/api/v1/staff?search=ahmed')
            ->assertOk()
            ->assertJsonCount(1, 'data.items')
            ->assertJsonPath('data.items.0.id', $doctor->id);
    }

    public function test_role_filter_ignores_roles_held_in_another_clinic(): void
    {
        $doctor = User::factory()->doctor()->for($this->tenant)->create();
        $receptionist = User::factory()->receptionist()->for($this->tenant)->create();

        $otherClinic = Tenant::factory()->create();
        $membership = ClinicMember::query()->create([
            'clinic_id' => $otherClinic->id,
            'user_id' => $receptionist->id,
        ]);
        $membership->roles()->attach(Role::query()->where('name', UserRole::DOCTOR->value)->value('id'));

        Sanctum::actingAs($this->owner, ['*']);

        $this->getJson('/api/v1/staff?role=doctor')
            ->assertOk()
            ->assertJsonCount(1, 'data.items')
            ->assertJsonPath('data.items.0.id', $doctor->id);
    }

    public function test_toggling_twice_restores_status_and_audits_each_change(): void
    {
        $doctor = User::factory()->doctor()->for($this->tenant)->create();

        Sanctum::actingAs($this->owner, ['*']);

        $this->patchJson("/api/v1/staff/{$doctor->id}/toggle-active")->assertOk()->assertJsonPath('data.is_active', false);
        $this->patchJson("/api/v1/staff/{$doctor->id}/toggle-active")->assertOk()->assertJsonPath('data.is_active', true);

        $this->assertSame(2, AuditLog::query()
            ->where('auditable_id', $doctor->id)
            ->where('action', AuditAction::STAFF_ACTIVE_STATUS_CHANGED)
            ->count());
    }

    public function test_role_change_updates_membership_roles_in_the_response(): void
    {
        $doctor = User::factory()->doctor()->for($this->tenant)->create();

        Sanctum::actingAs($this->owner, ['*']);

        $this->putJson("/api/v1/staff/{$doctor->id}", ['role' => UserRole::RECEPTIONIST->value])
            ->assertOk()
            ->assertJsonPath('data.role', UserRole::RECEPTIONIST->value)
            ->assertJsonPath('data.roles', [UserRole::RECEPTIONIST->value]);
    }

    public function test_owner_self_deactivation_error_follows_the_request_language(): void
    {
        Sanctum::actingAs($this->owner, ['*']);

        $this->withHeader('Accept-Language', 'ar')
            ->patchJson("/api/v1/staff/{$this->owner->id}/toggle-active")
            ->assertUnprocessable()
            ->assertJsonPath('errors.is_active.0', __('errors.owner_cannot_deactivate_self', [], 'ar'));
    }

    public function test_staff_audit_records_the_acting_owner(): void
    {
        $doctor = User::factory()->doctor()->for($this->tenant)->create();

        Sanctum::actingAs($this->owner, ['*']);

        $this->patchJson("/api/v1/staff/{$doctor->id}/toggle-active")->assertOk();

        $this->assertDatabaseHas('audit_logs', [
            'action' => AuditAction::STAFF_ACTIVE_STATUS_CHANGED->value,
            'auditable_id' => $doctor->id,
            'user_id' => $this->owner->id,
        ]);
    }

    public function test_staff_list_rejects_an_unknown_role_filter(): void
    {
        Sanctum::actingAs($this->owner, ['*']);

        $this->getJson('/api/v1/staff?role=janitor')
            ->assertUnprocessable()
            ->assertJsonValidationErrors(['role']);
    }

    public function test_staff_list_accepts_true_and_false_from_the_query_string(): void
    {
        User::factory()->doctor()->for($this->tenant)->create();
        User::factory()->receptionist()->for($this->tenant)->create(['is_active' => false]);

        Sanctum::actingAs($this->owner, ['*']);

        $this->getJson('/api/v1/staff?is_active=true')->assertOk()->assertJsonCount(1, 'data.items');
        $this->getJson('/api/v1/staff?is_active=false')->assertOk()->assertJsonCount(1, 'data.items');
    }

    public function test_staff_list_caps_a_large_page_size(): void
    {
        Sanctum::actingAs($this->owner, ['*']);

        $this->getJson('/api/v1/staff?per_page=500')
            ->assertOk()
            ->assertJsonPath('data.meta.per_page', 50);
    }

    public function test_staff_locale_must_be_a_supported_language(): void
    {
        Sanctum::actingAs($this->owner, ['*']);

        $this->postJson('/api/v1/staff', [
            'name' => 'New Doctor',
            'email' => 'new.doctor@clinic.com',
            'password' => 'password123',
            'role' => UserRole::DOCTOR->value,
            'locale' => 'fr',
        ])->assertUnprocessable()->assertJsonValidationErrors(['locale']);
    }

    public function test_staff_list_query_count_does_not_grow_with_the_number_of_staff(): void
    {
        Sanctum::actingAs($this->owner, ['*']);
        // Warm up once so both measured requests start with the signed-in owner already loaded.
        $this->getJson('/api/v1/staff')->assertOk();

        User::factory()->doctor()->for($this->tenant)->count(2)->create();
        $fewStaff = $this->countQueries(fn () => $this->getJson('/api/v1/staff')->assertOk());

        User::factory()->receptionist()->for($this->tenant)->count(6)->create();
        $manyStaff = $this->countQueries(fn () => $this->getJson('/api/v1/staff')->assertOk());

        $this->assertSame($fewStaff, $manyStaff);
    }

    public function test_staff_permission_denial_follows_the_request_language(): void
    {
        $doctor = User::factory()->doctor()->for($this->tenant)->create();

        Sanctum::actingAs($doctor, ['*']);

        $this->withHeader('Accept-Language', 'ar')
            ->getJson('/api/v1/staff')
            ->assertForbidden()
            ->assertJsonPath('message', __('errors.insufficient_permissions', [], 'ar'));
    }

    private function countQueries(callable $request): int
    {
        DB::flushQueryLog();
        DB::enableQueryLog();

        $request();

        $count = count(DB::getQueryLog());
        DB::disableQueryLog();

        return $count;
    }
}
