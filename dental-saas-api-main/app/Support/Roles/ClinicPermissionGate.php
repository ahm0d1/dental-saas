<?php

namespace App\Support\Roles;

use App\Models\ClinicRolePermission;
use App\Models\Role;
use App\Models\Tenant;
use App\Models\User;
use Illuminate\Support\Str;

/**
 * One lookup per clinic per request. The user's role picks the row.
 * A saved value is used only when the owner changed it from the baseline.
 */
class ClinicPermissionGate
{
    /** @var list<string> */
    public const EDITABLE_ROLES = ['doctor', 'receptionist'];

    /** @var array<string, array<string, array<string, bool>>> */
    private array $stored = [];

    /** @var array<string, true> */
    private array $loaded = [];

    /** @var array<string, Tenant|null> */
    private array $tenants = [];

    public function flush(): void
    {
        $this->stored = [];
        $this->loaded = [];
        $this->tenants = [];
    }

    /**
     * True, false, or null when this clinic has not changed the baseline for any of the user's roles.
     *
     * A user can hold several roles. A role the owner revoked must not grant through the
     * caller's role check, which looks at all roles at once. So once one role is revoked,
     * the answer is null only when an unchanged role grants the permission by baseline.
     */
    public function override(User $user, string $permission): ?bool
    {
        $tenantId = $user->tenant_id;

        if (! is_string($tenantId) || $tenantId === '') {
            return null;
        }

        $baseline = ClinicPermissionCatalog::baseline();
        $rows = $this->rows($tenantId);
        $explicitGrant = false;
        $explicitRevoke = false;
        $deferredToRole = false;
        $deferredGrants = false;

        foreach ($user->currentClinicRoleNames() as $role) {
            if ($role === 'owner') {
                return true;
            }

            if (! isset($baseline[$role])) {
                continue;
            }

            $default = (bool) ($baseline[$role][$permission] ?? false);
            $saved = $rows[$role][$permission] ?? null;

            if ($saved === null || (bool) $saved === $default) {
                $deferredToRole = true;
                $deferredGrants = $deferredGrants || $default;

                continue;
            }

            if ((bool) $saved) {
                $explicitGrant = true;
            } else {
                $explicitRevoke = true;
            }
        }

        if ($explicitGrant) {
            return true;
        }

        if ($deferredToRole && (! $explicitRevoke || $deferredGrants)) {
            return null;
        }

        return false;
    }

    /**
     * The clinic's saved value when the owner changed it, otherwise the baseline. Owner always.
     */
    public function allows(User $user, string $permission): bool
    {
        return $user->clinicCan($permission, $this->baselineAllows($user, $permission));
    }

    public function baselineAllows(User $user, string $permission): bool
    {
        $baseline = ClinicPermissionCatalog::baseline();

        foreach ($user->currentClinicRoleNames() as $role) {
            if (($baseline[$role][$permission] ?? false) === true) {
                return true;
            }
        }

        return false;
    }

    /**
     * Flags for the signed-in user. Owner keeps every permission.
     *
     * @return array<string, bool>
     */
    public function forUser(User $user): array
    {
        $baseline = ClinicPermissionCatalog::baseline();
        $keys = array_keys(ClinicPermissionCatalog::labels());
        $roles = $user->currentClinicRoleNames();

        if (in_array('owner', $roles, true)) {
            return $this->closeDisabledModules($this->clinicOf($user), $baseline['owner']);
        }

        $rows = is_string($user->tenant_id) ? $this->rows($user->tenant_id) : [];
        $granted = array_fill_keys($keys, false);

        foreach ($roles as $role) {
            $defaults = $baseline[$role] ?? null;

            if ($defaults === null) {
                continue;
            }

            $saved = $rows[$role] ?? [];

            foreach ($keys as $key) {
                $value = array_key_exists($key, $saved) ? (bool) $saved[$key] : (bool) $defaults[$key];
                $granted[$key] = $granted[$key] || $value;
            }
        }

        return $this->closeDisabledModules($this->clinicOf($user), $granted);
    }

    /**
     * @param  array<string, bool>  $permissions
     */
    public function save(string $tenantId, string $role, array $permissions): void
    {
        $baseline = ClinicPermissionCatalog::baseline()[$role];
        $merged = $baseline;

        foreach ($permissions as $key => $value) {
            if (array_key_exists($key, $baseline)) {
                $merged[$key] = (bool) $value;
            }
        }

        ClinicRolePermission::query()->updateOrCreate(
            ['tenant_id' => $tenantId, 'role' => $role],
            ['permissions' => $merged],
        );

        $this->flush();
    }

    /**
     * @return array{roles: list<array{name: string, label: string, permissions: array<string, bool>}>, catalog: list<array{key: string, label: string}>}
     */
    public function editorPayload(string $tenantId): array
    {
        $baseline = ClinicPermissionCatalog::baseline();
        $rows = $this->rows($tenantId);
        $labels = Role::query()->whereIn('name', self::EDITABLE_ROLES)->pluck('label', 'name');
        $roles = [];

        foreach (self::EDITABLE_ROLES as $role) {
            $saved = $rows[$role] ?? [];
            $permissions = $baseline[$role];

            foreach ($permissions as $key => $default) {
                if (array_key_exists($key, $saved)) {
                    $permissions[$key] = (bool) $saved[$key];
                }
            }

            $roles[] = [
                'name' => $role,
                'label' => $labels[$role] ?: ucfirst($role),
                'permissions' => $permissions,
            ];
        }

        // Keys of a module the clinic does not have are hidden. The roles keep their saved
        // values, so turning the module back on restores the owner's earlier choices.
        $tenant = $this->clinic($tenantId);
        $catalog = [];

        foreach (ClinicPermissionCatalog::labels() as $key => $label) {
            if ($tenant !== null && ! $tenant->allowsPermission($key)) {
                continue;
            }

            $catalog[] = ['key' => $key, 'label' => $label];
        }

        return [
            'roles' => $roles,
            'catalog' => $catalog,
        ];
    }

    /**
     * The user's current clinic. Uses the relation the tenant middleware loaded, otherwise one
     * cached lookup per clinic (staff lists, policies called outside a request).
     */
    public function clinicOf(User $user): ?Tenant
    {
        if ($user->relationLoaded('tenant')) {
            return $user->tenant;
        }

        return is_string($user->tenant_id) ? $this->clinic($user->tenant_id) : null;
    }

    private function clinic(string $tenantId): ?Tenant
    {
        if (! array_key_exists($tenantId, $this->tenants)) {
            $this->tenants[$tenantId] = Str::isUuid($tenantId) ? Tenant::query()->find($tenantId) : null;
        }

        return $this->tenants[$tenantId];
    }

    /**
     * @param  array<string, bool>  $flags
     * @return array<string, bool>
     */
    private function closeDisabledModules(?Tenant $tenant, array $flags): array
    {
        if ($tenant === null) {
            return $flags;
        }

        foreach ($flags as $key => $value) {
            if ($value && ! $tenant->allowsPermission($key)) {
                $flags[$key] = false;
            }
        }

        return $flags;
    }

    /**
     * @return array<string, array<string, bool>>
     */
    private function rows(string $tenantId): array
    {
        if (! Str::isUuid($tenantId)) {
            return [];
        }

        if (isset($this->loaded[$tenantId])) {
            return $this->stored[$tenantId] ?? [];
        }

        $this->loaded[$tenantId] = true;
        $this->stored[$tenantId] = [];

        $records = ClinicRolePermission::query()
            ->where('tenant_id', $tenantId)
            ->get(['role', 'permissions']);

        foreach ($records as $record) {
            $permissions = [];

            foreach ((array) $record->permissions as $key => $value) {
                $permissions[(string) $key] = (bool) $value;
            }

            $this->stored[$tenantId][$record->role] = $permissions;
        }

        return $this->stored[$tenantId];
    }
}
