<?php

namespace App\Policies;

use App\Enums\UserRole;
use App\Models\Medicine;
use App\Models\User;

class MedicinePolicy
{
    public function before(User $user, string $ability): ?bool
    {
        if ($user->isOwner()) {
            return true;
        }

        return null;
    }

    public function viewAny(User $user): bool
    {
        return $this->canView($user);
    }

    public function view(User $user, Medicine $medicine): bool
    {
        return $user->tenant_id === $medicine->tenant_id && $this->canView($user);
    }

    public function create(User $user): bool
    {
        return $this->canManage($user);
    }

    public function update(User $user, Medicine $medicine): bool
    {
        return $user->tenant_id === $medicine->tenant_id && $this->canManage($user);
    }

    public function deactivate(User $user, Medicine $medicine): bool
    {
        return $user->tenant_id === $medicine->tenant_id && $this->canManage($user);
    }

    public function restore(User $user, Medicine $medicine): bool
    {
        return $user->tenant_id === $medicine->tenant_id && $this->canManage($user);
    }

    private function canView(User $user): bool
    {
        if ($user->clinicCan('prescription:view', $user->hasAnyClinicRole([
            UserRole::DOCTOR,
            UserRole::RECEPTIONIST,
        ]))) {
            return true;
        }

        return $user->clinicCan('medicine:manage', $user->hasAnyClinicRole([
            UserRole::DOCTOR,
        ]));
    }

    private function canManage(User $user): bool
    {
        return $user->clinicCan('medicine:manage', $user->hasAnyClinicRole([
            UserRole::DOCTOR,
        ]));
    }
}
