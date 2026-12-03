<?php

namespace App\Policies;

use App\Enums\UserRole;
use App\Models\Patient;
use App\Models\ToothNote;
use App\Models\User;

class ToothNotePolicy
{
    public function viewAny(User $user, Patient $patient): bool
    {
        return $user->tenant_id === $patient->tenant_id
            && $user->clinicCan('toothRecord:view', $user->hasAnyClinicRole([
                UserRole::OWNER,
                UserRole::DOCTOR,
            ]));
    }

    public function create(User $user, Patient $patient): bool
    {
        return $user->tenant_id === $patient->tenant_id
            && $user->clinicCan('toothRecord:create', $user->hasAnyClinicRole([
                UserRole::OWNER,
                UserRole::DOCTOR,
            ]));
    }

    public function delete(User $user, ToothNote $toothNote): bool
    {
        if ($user->tenant_id !== $toothNote->tenant_id) {
            return false;
        }

        return $user->id === $toothNote->created_by || $user->isOwner();
    }
}
