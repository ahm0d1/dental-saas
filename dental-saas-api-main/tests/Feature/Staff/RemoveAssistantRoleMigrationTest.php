<?php

namespace Tests\Feature\Staff;

use App\Models\Tenant;
use App\Models\User;
use App\Support\Tenancy\CurrentTenant;
use Illuminate\Support\Facades\DB;
use Tests\TestCase;

class RemoveAssistantRoleMigrationTest extends TestCase
{
    public function test_assistants_become_inactive_receptionists_and_the_role_is_removed(): void
    {
        $tenant = Tenant::factory()->create();
        app(CurrentTenant::class)->set($tenant->id);
        $now = now();

        $assistantRoleId = DB::table('roles')->insertGetId([
            'name' => 'assistant',
            'label' => 'Assistant',
            'created_at' => $now,
            'updated_at' => $now,
        ]);

        $assistant = User::factory()->receptionist()->for($tenant)->create();
        DB::table('users')->where('id', $assistant->id)->update(['role' => 'assistant']);
        $assistantMemberId = $this->memberId($assistant);
        DB::table('clinic_member_role')->where('clinic_member_id', $assistantMemberId)->delete();
        DB::table('clinic_member_role')->insert(['clinic_member_id' => $assistantMemberId, 'role_id' => $assistantRoleId]);
        $assistant->createToken('phone');

        $doctor = User::factory()->doctor()->for($tenant)->create();
        $doctorMemberId = $this->memberId($doctor);
        DB::table('clinic_member_role')->insert(['clinic_member_id' => $doctorMemberId, 'role_id' => $assistantRoleId]);

        DB::table('clinic_role_permissions')->insert([
            'tenant_id' => $tenant->id,
            'role' => 'assistant',
            'permissions' => json_encode(['patient:view' => true]),
            'created_at' => $now,
            'updated_at' => $now,
        ]);

        (require database_path('migrations/2026_11_21_120000_remove_assistant_role.php'))->up();

        $this->assertDatabaseHas('users', ['id' => $assistant->id, 'role' => 'receptionist', 'is_active' => false]);
        $this->assertDatabaseHas('clinic_members', ['id' => $assistantMemberId, 'is_active' => false]);
        $this->assertSame(['receptionist'], $this->roleNames($assistantMemberId));
        $this->assertDatabaseMissing('personal_access_tokens', ['tokenable_id' => $assistant->id]);

        $this->assertDatabaseHas('clinic_members', ['id' => $doctorMemberId, 'is_active' => true]);
        $this->assertSame(['doctor'], $this->roleNames($doctorMemberId));

        $this->assertDatabaseMissing('roles', ['name' => 'assistant']);
        $this->assertDatabaseMissing('clinic_role_permissions', ['role' => 'assistant']);
    }

    private function memberId(User $user): string
    {
        return (string) DB::table('clinic_members')->where('user_id', $user->id)->value('id');
    }

    /**
     * @return list<string>
     */
    private function roleNames(string $memberId): array
    {
        return DB::table('clinic_member_role')
            ->join('roles', 'roles.id', '=', 'clinic_member_role.role_id')
            ->where('clinic_member_id', $memberId)
            ->pluck('roles.name')
            ->all();
    }
}
