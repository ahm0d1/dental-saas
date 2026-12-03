<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Support\Facades\DB;

/**
 * The assistant role is gone. Only test accounts still had it.
 *
 * A membership whose only role was assistant becomes an inactive receptionist,
 * so nobody gains receptionist access (money) without the owner turning them on.
 * A membership with other roles just loses assistant.
 */
return new class extends Migration
{
    public function up(): void
    {
        DB::transaction(function (): void {
            $assistantRoleId = DB::table('roles')->where('name', 'assistant')->value('id');
            $receptionistRoleId = DB::table('roles')->where('name', 'receptionist')->value('id');
            $deactivatedUserIds = [];

            if ($assistantRoleId !== null) {
                $memberIds = DB::table('clinic_member_role')
                    ->where('role_id', $assistantRoleId)
                    ->pluck('clinic_member_id');

                foreach ($memberIds as $memberId) {
                    DB::table('clinic_member_role')
                        ->where('clinic_member_id', $memberId)
                        ->where('role_id', $assistantRoleId)
                        ->delete();

                    $hasOtherRoles = DB::table('clinic_member_role')
                        ->where('clinic_member_id', $memberId)
                        ->exists();

                    if ($hasOtherRoles || $receptionistRoleId === null) {
                        continue;
                    }

                    DB::table('clinic_member_role')->insert([
                        'clinic_member_id' => $memberId,
                        'role_id' => $receptionistRoleId,
                    ]);

                    DB::table('clinic_members')->where('id', $memberId)->update([
                        'is_active' => false,
                        'updated_at' => now(),
                    ]);
                }
            }

            $legacyAssistantIds = DB::table('users')->where('role', 'assistant')->pluck('id')->all();

            if ($legacyAssistantIds !== []) {
                DB::table('users')->whereIn('id', $legacyAssistantIds)->update([
                    'role' => 'receptionist',
                    'is_active' => false,
                    'updated_at' => now(),
                ]);

                $deactivatedUserIds = $legacyAssistantIds;
            }

            if ($deactivatedUserIds !== []) {
                DB::table('personal_access_tokens')
                    ->where('tokenable_type', 'App\\Models\\User')
                    ->whereIn('tokenable_id', $deactivatedUserIds)
                    ->delete();
            }

            DB::table('clinic_role_permissions')->where('role', 'assistant')->delete();

            if ($assistantRoleId !== null) {
                DB::table('roles')->where('id', $assistantRoleId)->delete();
            }
        });
    }

    /**
     * Brings the role row back only. Converted members stay receptionists.
     */
    public function down(): void
    {
        if (DB::table('roles')->where('name', 'assistant')->exists()) {
            return;
        }

        DB::table('roles')->insert([
            'name' => 'assistant',
            'label' => 'Assistant',
            'created_at' => now(),
            'updated_at' => now(),
        ]);
    }
};
