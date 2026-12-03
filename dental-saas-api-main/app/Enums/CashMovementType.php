<?php

namespace App\Enums;

/**
 * Cash drawer movements that are neither patient payments nor expenses. Always cash.
 */
enum CashMovementType: string
{
    case CASH_IN = 'cash_in';
    case OWNER_WITHDRAWAL = 'owner_withdrawal';
    case BANK_DEPOSIT = 'bank_deposit';
    case CASH_OUT = 'cash_out';

    public function isInflow(): bool
    {
        return $this === self::CASH_IN;
    }

    public function direction(): string
    {
        return $this->isInflow() ? 'in' : 'out';
    }

    /**
     * Generic types need a note so the count can be explained later.
     */
    public function requiresNotes(): bool
    {
        return $this === self::CASH_IN || $this === self::CASH_OUT;
    }
}
