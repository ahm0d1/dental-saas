<?php

namespace App\Policies;

use App\Models\User;
use App\Models\WaitlistEntry;

class WaitlistEntryPolicy
{
    public function viewAny(User $user): bool
    {
        return $user->clinicCan('waitlist:view', false);
    }

    public function view(User $user, WaitlistEntry $waitlistEntry): bool
    {
        return $user->tenant_id === $waitlistEntry->tenant_id
            && $user->clinicCan('waitlist:view', false);
    }

    public function create(User $user): bool
    {
        return $user->clinicCan('waitlist:manage', false);
    }

    public function update(User $user, WaitlistEntry $waitlistEntry): bool
    {
        return $user->tenant_id === $waitlistEntry->tenant_id
            && $user->clinicCan('waitlist:manage', false);
    }

    public function delete(User $user, WaitlistEntry $waitlistEntry): bool
    {
        return $user->tenant_id === $waitlistEntry->tenant_id
            && $user->clinicCan('waitlist:manage', false);
    }
}
