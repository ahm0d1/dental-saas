<?php

namespace App\Services;

use App\Enums\AuditAction;
use App\Enums\UserRole;
use App\Models\AuditLog;
use App\Models\User;
use App\Support\Roles\ClinicMembershipSync;
use App\Support\Tenancy\CurrentTenant;
use Illuminate\Contracts\Pagination\LengthAwarePaginator;
use Illuminate\Support\Collection;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Hash;
use Illuminate\Validation\ValidationException;

class UserService
{
    public function __construct(private readonly CurrentTenant $currentTenant) {}

    public function list(array $filters, int $perPage): LengthAwarePaginator
    {
        $query = User::query()
            ->with('clinicMembers.roles')
            ->where('role', '!=', UserRole::OWNER->value)
            ->whereDoesntHave('clinicMembers', function ($members) {
                $members->whereColumn('clinic_members.clinic_id', 'users.tenant_id')
                    ->whereHas('roles', fn ($roles) => $roles->where('name', UserRole::OWNER->value));
            });

        if (! empty($filters['role'])) {
            $role = (string) $filters['role'];
            $clinicId = (string) $this->currentTenant->id();

            $query->where(fn ($staff) => $staff->where('role', $role)
                ->orWhere(fn ($members) => User::constrainUsersWithClinicRole($members, $clinicId, $role)));
        }

        // "0" and "false" are real filter values, so empty() cannot be used here.
        if (isset($filters['is_active']) && $filters['is_active'] !== '') {
            $query->where('is_active', filter_var($filters['is_active'], FILTER_VALIDATE_BOOLEAN));
        }

        if (! empty($filters['search'])) {
            $search = (string) $filters['search'];
            $query->where(fn ($q) => $q->whereLike('name', "%{$search}%")
                ->orWhereLike('email', "%{$search}%"));
        }

        return $query->latest()->paginate($perPage);
    }

    /**
     * Active doctors of the current clinic, by name. With a day, those working that day come first.
     */
    public function listDoctors(?string $day = null): Collection
    {
        $clinicId = $this->currentTenant->id();

        if (! $clinicId) {
            return collect();
        }

        $doctors = User::query()
            ->withoutGlobalScope('tenant')
            ->where('is_active', true)
            ->where(fn ($query) => User::constrainUsersWithClinicRole($query, (string) $clinicId, UserRole::DOCTOR->value))
            ->orderBy('name')
            ->get(['id', 'name', 'working_days']);

        if ($day === null) {
            return $doctors;
        }

        return $doctors
            ->sortBy([
                fn (User $user) => in_array($day, $user->working_days ?? [], true) ? 0 : 1,
                fn (User $user) => $user->name,
            ])
            ->values();
    }

    public function create(array $data): User
    {
        $data = $this->withHashedPassword($data);

        $role = UserRole::from($data['role']);
        $this->applyWorkingDaysForRole($data, $role, isUpdate: false);

        // The created event adds the clinic membership. Both rows are saved or neither is.
        return DB::transaction(fn (): User => User::create($data));
    }

    public function update(User $user, array $data, User $actor): User
    {
        $previousRole = $user->role?->value;
        $roleChanged = array_key_exists('role', $data);

        if ($user->isOwner()) {
            unset($data['role']);
            $roleChanged = false;
        }

        $passwordChanged = ! empty($data['password']);
        $data = $this->withHashedPassword($data);

        $role = isset($data['role']) ? UserRole::from($data['role']) : $user->role;
        $this->applyWorkingDaysForRole($data, $role, isUpdate: true);

        // users.role and the membership roles must change together.
        DB::transaction(function () use ($user, $data, $actor, $passwordChanged, $roleChanged, $previousRole): void {
            $user->update($data);

            if ($passwordChanged) {
                $this->revokeTokensAfterPasswordChange($user, $actor);
            }

            if ($roleChanged) {
                ClinicMembershipSync::replaceLegacyRole($user);
            }

            if ($roleChanged && $previousRole !== $user->role?->value) {
                $this->writeStaffAudit(
                    $user,
                    $actor,
                    AuditAction::STAFF_ROLE_CHANGED,
                    ['role' => $previousRole],
                    ['role' => $user->role?->value],
                );
            }
        });

        return $user->refresh();
    }

    /**
     * The signed-in user edits their own name, contact details, language or password.
     *
     * @param  array<string, mixed>  $data  validated by UpdateProfileRequest
     */
    public function updateProfile(User $user, array $data): User
    {
        $passwordChanged = ! empty($data['password']);
        unset($data['current_password']);

        $user->update($this->withHashedPassword($data));

        if ($passwordChanged) {
            $user->revokeOtherTokens();
        }

        return $user;
    }

    public function toggleActive(User $user, User $actor): User
    {
        // The row lock makes a double click flip the status twice in order, not lose one flip.
        return DB::transaction(function () use ($user, $actor): User {
            $locked = User::query()->whereKey($user->getKey())->lockForUpdate()->firstOrFail();

            if ($actor->is($locked) && $locked->isOwner() && $locked->is_active) {
                throw ValidationException::withMessages([
                    'is_active' => __('errors.owner_cannot_deactivate_self'),
                ]);
            }

            $wasActive = $locked->is_active;
            $locked->update(['is_active' => ! $wasActive]);

            $this->writeStaffAudit(
                $locked,
                $actor,
                AuditAction::STAFF_ACTIVE_STATUS_CHANGED,
                ['is_active' => $wasActive],
                ['is_active' => $locked->is_active],
            );

            return $locked;
        });
    }

    /**
     * Turns a plain "password" field into "password_hash". An empty password leaves the hash unchanged.
     *
     * @param  array<string, mixed>  $data
     * @return array<string, mixed>
     */
    private function withHashedPassword(array $data): array
    {
        if (! empty($data['password'])) {
            $data['password_hash'] = Hash::make($data['password']);
        }

        unset($data['password']);

        return $data;
    }

    /**
     * The staff member signs in again everywhere.
     * An owner editing their own record keeps the session they are using.
     */
    private function revokeTokensAfterPasswordChange(User $user, User $actor): void
    {
        if ($actor->is($user)) {
            $actor->revokeOtherTokens();

            return;
        }

        $user->tokens()->delete();
    }

    /**
     * @param  array<string, mixed>  $data
     */
    private function applyWorkingDaysForRole(array &$data, UserRole $role, bool $isUpdate): void
    {
        if ($role !== UserRole::DOCTOR) {
            $data['working_days'] = null;

            return;
        }

        if ($isUpdate && ! array_key_exists('working_days', $data)) {
            unset($data['working_days']);
        }
    }

    /**
     * @param  array<string, mixed>  $oldValues
     * @param  array<string, mixed>  $newValues
     */
    private function writeStaffAudit(User $staff, User $actor, AuditAction $action, array $oldValues, array $newValues): void
    {
        AuditLog::query()->create([
            'tenant_id' => $staff->tenant_id,
            'user_id' => $actor->id,
            'action' => $action,
            'auditable_type' => $staff->getMorphClass(),
            'auditable_id' => $staff->id,
            'old_values' => $oldValues,
            'new_values' => $newValues,
        ]);
    }
}
