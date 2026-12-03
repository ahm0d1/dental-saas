<?php

namespace App\Policies;

use App\Enums\UserRole;
use App\Models\Prescription;
use App\Models\User;

class PrescriptionPolicy
{
    public function viewAny(User $user): bool
    {
        return $this->canView($user);
    }

    public function view(User $user, Prescription $prescription): bool
    {
        return $user->tenant_id === $prescription->tenant_id && $this->canView($user);
    }

    public function create(User $user): bool
    {
        return $this->canWrite($user);
    }

    public function update(User $user, Prescription $prescription): bool
    {
        return $this->canMutate($user, $prescription);
    }

    public function delete(User $user, Prescription $prescription): bool
    {
        return $this->canMutate($user, $prescription);
    }

    public function uploadImage(User $user, Prescription $prescription): bool
    {
        return $this->canMutate($user, $prescription);
    }

    private function canView(User $user): bool
    {
        return $user->clinicCan('prescription:view', $user->hasAnyClinicRole([
            UserRole::DOCTOR,
            UserRole::RECEPTIONIST,
        ]));
    }

    private function canWrite(User $user): bool
    {
        return $user->clinicCan('prescription:write', $user->hasAnyClinicRole([
            UserRole::DOCTOR,
        ]));
    }

    private function canMutate(User $user, Prescription $prescription): bool
    {
        if ($user->tenant_id !== $prescription->tenant_id || ! $this->canWrite($user)) {
            return false;
        }

        return $user->isOwner() || $user->id === $prescription->doctor_id;
    }
}
