<?php

namespace App\Treasury;

use App\Models\CashClosing;
use App\Models\User;
use App\Support\Roles\ClinicPermissionGate;

/**
 * Who may read which treasury day. Reception (treasury:view) sees today, the day new rows go to,
 * and closed days still waiting for their cash count; any other day needs treasury:history.
 */
final class TreasuryAccess
{
    public function __construct(
        private readonly BusinessDay $businessDay,
        private readonly ClinicPermissionGate $gate,
    ) {}

    public function can(User $user, string $permission): bool
    {
        return $user->clinicCan($permission, $this->gate->baselineAllows($user, $permission));
    }

    public function canViewDay(User $user, string $date): bool
    {
        if ($this->can($user, 'treasury:history')) {
            return true;
        }

        if (! $this->can($user, 'treasury:view')) {
            return false;
        }

        return in_array($date, [$this->businessDay->today(), $this->businessDay->forNewEntry()], true)
            || $this->isPendingCount($date);
    }

    /**
     * Closing by hand: the current day for reception, any day with history access.
     */
    public function canCloseDay(User $user, string $date): bool
    {
        return $this->can($user, 'treasury:close') && $this->canViewDay($user, $date);
    }

    /**
     * Same days as reading, so reception can count an older day still waiting for its count.
     */
    public function canCountDay(User $user, string $date): bool
    {
        return $this->can($user, 'treasury:close') && $this->canViewDay($user, $date);
    }

    /**
     * Reviewing a difference needs seeing it, so treasury:history goes with treasury:review.
     */
    public function canReview(User $user): bool
    {
        return $this->can($user, 'treasury:review') && $this->can($user, 'treasury:history');
    }

    private function isPendingCount(string $date): bool
    {
        return CashClosing::query()->pendingCount()->where('business_date', $date)->exists();
    }
}
