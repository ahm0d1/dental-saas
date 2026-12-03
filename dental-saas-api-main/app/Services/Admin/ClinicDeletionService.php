<?php

namespace App\Services\Admin;

use App\Enums\TenantStatus;
use App\Models\AdminAuditLog;
use App\Models\AdminUser;
use App\Models\Clinic;
use App\Models\ClinicMember;
use App\Models\Tenant;
use App\Models\User;
use App\Support\Tenancy\CurrentTenant;
use Carbon\Carbon;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\File;
use Illuminate\Support\Facades\Hash;
use Illuminate\Support\Facades\Log;
use Illuminate\Support\Facades\Storage;
use Illuminate\Validation\ValidationException;
use Throwable;

class ClinicDeletionService
{
    public const NOT_SUSPENDED = 'not_suspended';

    public const SUSPENDED_RECENTLY = 'suspended_recently';

    public const EXPORT_REQUIRED = 'export_required';

    private const EXPORT_HOURS = 24;

    /**
     * Child rows first. Soft-deleted rows are included because this uses the query builder.
     *
     * @var list<string>
     */
    private const TABLES_BEFORE_USERS = [
        'refunds',
        'invoice_items',
        'payments',
        'prescription_items',
        'prescriptions',
        'lab_works',
        'xray_attachments',
        'tooth_records',
        'waitlist_entries',
        'treatment_sessions',
        'tooth_notes',
        'patient_treatment_teeth',
        'invoices',
        'appointments',
        'patient_treatments',
        'treatment_plans',
        'cash_handovers',
        'cash_movements',
        'cash_closing_revisions',
        'cash_closings',
        'expenses',
        'inventory_transactions',
        'idempotency_keys',
    ];

    /**
     * @var list<string>
     */
    private const TABLES_AFTER_USERS = [
        'patients',
        'labs',
        'lab_work_types',
        'medicines',
        'treatment_templates',
        'inventory_items',
        'clinic_role_permissions',
        'subscriptions',
        'audit_logs',
    ];

    public function __construct(
        private readonly AdminAuditLogger $audit,
        private readonly AdminMembershipService $memberships,
        private readonly CurrentTenant $currentTenant,
    ) {}

    /**
     * @return array{allowed: bool, blockers: list<string>, deletable_at: string|null}
     */
    public function state(Tenant $clinic): array
    {
        $days = max(1, (int) config('clinic.deletion_suspension_days', 7));
        $suspendedAt = $clinic->suspended_at;
        $inactive = $clinic->status === TenantStatus::INACTIVE && $suspendedAt !== null;
        $deletableAt = $inactive ? $suspendedAt->copy()->addDays($days) : null;
        $blockers = [];

        if (! $inactive) {
            $blockers[] = self::NOT_SUSPENDED;
        } elseif ($suspendedAt->greaterThan(now()->subDays($days))) {
            $blockers[] = self::SUSPENDED_RECENTLY;
        }

        if (! $this->hasFreshExport($clinic->id, $suspendedAt)) {
            $blockers[] = self::EXPORT_REQUIRED;
        }

        return [
            'allowed' => $blockers === [],
            'blockers' => $blockers,
            'deletable_at' => $deletableAt?->toIso8601String(),
        ];
    }

    /**
     * @param  array{confirm_name: string, admin_password: string}  $input
     * @return array{counts: array<string, int>, file_failures: list<string>}
     */
    public function delete(Clinic $clinic, AdminUser $admin, array $input, Request $request): array
    {
        $this->assertDeletable($clinic, $input, $admin);
        $plan = $this->plan($clinic->id);

        $counts = DB::transaction(function () use ($clinic, $admin, $input, $request, $plan): array {
            $locked = Clinic::query()->whereKey($clinic->id)->lockForUpdate()->firstOrFail();
            $this->assertDeletable($locked, $input, $admin);

            return $this->purge($locked, $plan, $admin, $request);
        });

        return [
            'counts' => $counts,
            'file_failures' => $this->deleteFiles($clinic->id, $plan),
        ];
    }

    /**
     * What a purge of this clinic would remove, for the CLI preview. Read-only.
     *
     * @return array{
     *     rows: array<string, int>,
     *     users_deleted: list<string>,
     *     users_moved: list<array{email: string, destination: string}>,
     *     members_detached: int
     * }
     */
    public function preview(Clinic $clinic): array
    {
        $clinicId = (string) $clinic->id;
        $plan = $this->plan($clinicId);
        $rows = [];

        foreach ([...self::TABLES_BEFORE_USERS, ...self::TABLES_AFTER_USERS] as $table) {
            $count = DB::table($table)->where('tenant_id', $clinicId)->count();

            if ($count > 0) {
                $rows[$table] = $count;
            }
        }

        $moved = [];

        foreach ($plan['moved'] as $user) {
            $moved[] = [
                'email' => (string) DB::table('users')->where('id', $user['id'])->value('email'),
                'destination' => (string) DB::table('tenants')->where('id', $user['destination_clinic_id'])->value('name'),
            ];
        }

        return [
            'rows' => $rows,
            'users_deleted' => array_map(fn (array $user): string => $user['email'], $plan['deleted']),
            'users_moved' => $moved,
            'members_detached' => count($plan['guests']),
        ];
    }

    /**
     * CLI only (`clinic:purge`): delete a suspended clinic without the waiting period
     * and the export the web endpoint requires. Same lock, order, user moves,
     * file cleanup and `clinic.deleted` audit as delete().
     *
     * @return array{counts: array<string, int>, file_failures: list<string>}
     */
    public function purgeSuspended(Clinic $clinic, AdminUser $admin, Request $request): array
    {
        $plan = $this->plan((string) $clinic->id);

        $counts = DB::transaction(function () use ($clinic, $admin, $request, $plan): array {
            $locked = Clinic::query()->whereKey($clinic->id)->lockForUpdate()->firstOrFail();

            if ($locked->status !== TenantStatus::INACTIVE) {
                throw new \RuntimeException('Only a suspended clinic can be purged.');
            }

            return $this->purge($locked, $plan, $admin, $request, 'cli');
        });

        return [
            'counts' => $counts,
            'file_failures' => $this->deleteFiles((string) $clinic->id, $plan),
        ];
    }

    /**
     * @param  array{confirm_name: string, admin_password: string}  $input
     */
    private function assertDeletable(Tenant $clinic, array $input, AdminUser $admin): void
    {
        $errors = [];
        $state = $this->state($clinic);

        if (! $state['allowed']) {
            $errors['blockers'] = $state['blockers'];
        }

        if (trim($input['confirm_name']) !== $clinic->name) {
            $errors['confirm_name'] = ['The clinic name does not match.'];
        }

        $hash = $admin->getAuthPassword();

        if ($hash === '' || ! Hash::check($input['admin_password'], $hash)) {
            $errors['admin_password'] = ['The password is incorrect.'];
        }

        if ($errors !== []) {
            throw ValidationException::withMessages($errors);
        }
    }

    private function hasFreshExport(string $clinicId, ?Carbon $suspendedAt): bool
    {
        if ($suspendedAt === null) {
            return false;
        }

        return AdminAuditLog::query()
            ->where('action', 'clinic.exported')
            ->where(function ($query) use ($clinicId): void {
                $query->where('target_id', $clinicId)->orWhere('tenant_id', $clinicId);
            })
            ->where('created_at', '>', $suspendedAt)
            ->where('created_at', '>=', now()->subHours(self::EXPORT_HOURS))
            ->exists();
    }

    /**
     * @return array{
     *     moved: list<array{id: string, destination_clinic_id: string, destination_member_id: string, role: string, local_member_id: string|null}>,
     *     deleted: list<array{id: string, email: string, local_member_id: string|null}>,
     *     guests: list<string>,
     *     avatar_keys: list<string>,
     *     deleted_user_ids: list<string>
     * }
     */
    private function plan(string $clinicId): array
    {
        $moved = [];
        $deleted = [];
        $avatarKeys = [];
        $deletedUserIds = [];
        $homeIds = [];

        $users = DB::table('users')->where('tenant_id', $clinicId)->get(['id', 'email', 'avatar_url']);

        foreach ($users as $user) {
            $userId = (string) $user->id;
            $homeIds[] = $userId;
            $localMemberId = DB::table('clinic_members')
                ->where('clinic_id', $clinicId)
                ->where('user_id', $userId)
                ->value('id');
            $localMemberId = is_string($localMemberId) ? $localMemberId : null;

            $destination = DB::table('clinic_members')
                ->where('user_id', $userId)
                ->where('clinic_id', '!=', $clinicId)
                ->where('is_active', true)
                ->orderBy('created_at')
                ->orderBy('id')
                ->first(['id', 'clinic_id']);

            if ($destination !== null) {
                $role = $this->roleName((string) $destination->id);
                $moved[] = [
                    'id' => $userId,
                    'destination_clinic_id' => (string) $destination->clinic_id,
                    'destination_member_id' => (string) $destination->id,
                    'role' => $role ?? '',
                    'local_member_id' => $localMemberId,
                ];

                continue;
            }

            $deleted[] = [
                'id' => $userId,
                'email' => (string) $user->email,
                'local_member_id' => $localMemberId,
            ];
            $deletedUserIds[] = $userId;
            $avatarKey = $this->avatarKey(is_string($user->avatar_url) ? $user->avatar_url : null);
            if ($avatarKey !== null) {
                $avatarKeys[] = $avatarKey;
            }
        }

        $guestQuery = DB::table('clinic_members')->where('clinic_id', $clinicId);
        if ($homeIds !== []) {
            $guestQuery->whereNotIn('user_id', $homeIds);
        }

        return [
            'moved' => $moved,
            'deleted' => $deleted,
            'guests' => $guestQuery->pluck('id')->map(fn ($id): string => (string) $id)->all(),
            'avatar_keys' => $avatarKeys,
            'deleted_user_ids' => $deletedUserIds,
        ];
    }

    /**
     * @param  array{
     *     moved: list<array{id: string, destination_clinic_id: string, destination_member_id: string, role: string, local_member_id: string|null}>,
     *     deleted: list<array{id: string, email: string, local_member_id: string|null}>,
     *     guests: list<string>,
     *     avatar_keys: list<string>,
     *     deleted_user_ids: list<string>
     * }  $plan
     * @return array<string, int>
     */
    private function purge(Clinic $clinic, array $plan, AdminUser $admin, Request $request, ?string $source = null): array
    {
        $clinicId = (string) $clinic->id;
        $name = $clinic->name;
        $subdomain = $clinic->subdomain;
        $counts = [];

        DB::table('patient_treatments')
            ->where('tenant_id', $clinicId)
            ->whereNotNull('parent_treatment_id')
            ->update(['parent_treatment_id' => null]);

        foreach (self::TABLES_BEFORE_USERS as $table) {
            $counts[$table] = DB::table($table)->where('tenant_id', $clinicId)->delete();
        }

        $counts['users_moved'] = 0;
        $counts['users_deleted'] = 0;
        $counts['members_detached'] = 0;
        $counts['clinic_member_role'] = 0;
        $counts['clinic_members'] = 0;

        foreach ($plan['moved'] as $user) {
            DB::table('users')->where('id', $user['id'])->update([
                'tenant_id' => $user['destination_clinic_id'],
            ]);

            if ($user['role'] !== '') {
                $member = ClinicMember::query()->whereKey($user['destination_member_id'])->first();
                if ($member !== null) {
                    $this->currentTenant->set($user['destination_clinic_id']);
                    try {
                        $this->memberships->syncPrimaryRole($member, $user['role']);
                    } finally {
                        $this->currentTenant->clear();
                    }
                }
            }

            $this->deleteTokens($user['id']);
            $this->deleteMembership($user['local_member_id'], $counts);
            $counts['users_moved']++;
        }

        foreach ($plan['deleted'] as $user) {
            $this->deleteTokens($user['id']);
            DB::table('sessions')->where('user_id', $user['id'])->delete();
            DB::table('password_reset_tokens')->where('email', $user['email'])->delete();
            $this->deleteMembership($user['local_member_id'], $counts);
            DB::table('users')->where('id', $user['id'])->delete();
            $counts['users_deleted']++;
        }

        foreach ($plan['guests'] as $memberId) {
            $this->deleteMembership($memberId, $counts);
            $counts['members_detached']++;
        }

        $counts['users'] = $counts['users_deleted'];

        foreach (self::TABLES_AFTER_USERS as $table) {
            $counts[$table] = DB::table($table)->where('tenant_id', $clinicId)->delete();
        }

        $this->audit->log(
            $admin,
            'clinic.deleted',
            'clinic',
            $clinicId,
            null,
            null,
            array_filter([
                'name' => $name,
                'subdomain' => $subdomain,
                'counts' => $counts,
                'source' => $source,
            ], fn (mixed $value): bool => $value !== null),
            $request,
        );

        $counts['tenants'] = DB::table('tenants')->where('id', $clinicId)->delete();

        return $counts;
    }

    /**
     * @param  array<string, int>  $counts
     */
    private function deleteMembership(?string $memberId, array &$counts): void
    {
        if ($memberId === null) {
            return;
        }

        $counts['clinic_member_role'] += DB::table('clinic_member_role')->where('clinic_member_id', $memberId)->delete();
        $counts['clinic_members'] += DB::table('clinic_members')->where('id', $memberId)->delete();
    }

    private function deleteTokens(string $userId): void
    {
        DB::table('personal_access_tokens')
            ->where('tokenable_type', User::class)
            ->where('tokenable_id', $userId)
            ->delete();
    }

    private function roleName(string $memberId): ?string
    {
        $names = DB::table('clinic_member_role')
            ->join('roles', 'roles.id', '=', 'clinic_member_role.role_id')
            ->where('clinic_member_id', $memberId)
            ->pluck('roles.name');

        foreach (['owner', 'doctor', 'receptionist'] as $name) {
            if ($names->contains($name)) {
                return $name;
            }
        }

        $first = $names->first();

        return is_string($first) ? $first : null;
    }

    /**
     * @param  array{deleted_user_ids: list<string>, avatar_keys: list<string>}  $plan
     * @return list<string>
     */
    private function deleteFiles(string $clinicId, array $plan): array
    {
        $failures = [];
        $directories = [
            'media:xrays/'.$clinicId => [MediaStorage::DISK, 'xrays/'.$clinicId],
            'media:prescriptions/'.$clinicId => [MediaStorage::DISK, 'prescriptions/'.$clinicId],
            'media:prescription-letterheads/'.$clinicId => [MediaStorage::DISK, 'prescription-letterheads/'.$clinicId],
        ];

        foreach ($directories as $label => [$disk, $prefix]) {
            $this->attempt($label, function () use ($disk, $prefix): void {
                Storage::disk($disk)->deleteDirectory($prefix);
            }, $failures);
        }

        foreach ($plan['deleted_user_ids'] as $userId) {
            $label = 'avatars:tenants/'.$clinicId.'/users/'.$userId;
            $this->attempt($label, function () use ($clinicId, $userId): void {
                Storage::disk('avatars')->deleteDirectory('tenants/'.$clinicId.'/users/'.$userId);
            }, $failures);
        }

        foreach ($plan['avatar_keys'] as $key) {
            $this->attempt('avatars:'.$key, function () use ($key): void {
                Storage::disk('avatars')->delete($key);
            }, $failures);
        }

        $logo = public_path('tenant-logos/'.$clinicId);
        if (is_dir($logo)) {
            $this->attempt('public:tenant-logos/'.$clinicId, function () use ($logo): void {
                if (! File::deleteDirectory($logo)) {
                    throw new \RuntimeException('Could not delete the clinic logo folder.');
                }
            }, $failures);
        }

        $this->attempt('public:tenant-logos/'.$clinicId, function () use ($clinicId): void {
            Storage::disk('public')->deleteDirectory('tenant-logos/'.$clinicId);
        }, $failures);

        return $failures;
    }

    /**
     * @param  list<string>  $failures
     */
    private function attempt(string $label, callable $callback, array &$failures): void
    {
        try {
            $callback();
        } catch (Throwable $exception) {
            Log::warning('Clinic file deletion failed.', [
                'target' => $label,
                'error' => $exception->getMessage(),
            ]);
            $failures[] = $label;
        }
    }

    private function avatarKey(?string $stored): ?string
    {
        return MediaStorage::keyOn('avatars', $stored);
    }
}
