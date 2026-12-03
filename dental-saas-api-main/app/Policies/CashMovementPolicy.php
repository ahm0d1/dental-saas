<?php

namespace App\Policies;

use App\Models\CashMovement;
use App\Models\User;
use App\Treasury\TreasuryAccess;

class CashMovementPolicy
{
    public function __construct(private readonly TreasuryAccess $access) {}

    public function viewDay(User $user, string $date): bool
    {
        return $this->access->canViewDay($user, $date);
    }

    public function create(User $user): bool
    {
        return $this->access->can($user, 'cashMovement:create');
    }

    /**
     * Owner only, like deleting an expense.
     */
    public function delete(User $user, CashMovement $movement): bool
    {
        return $user->isOwner() && $user->tenant_id === $movement->tenant_id;
    }
}
