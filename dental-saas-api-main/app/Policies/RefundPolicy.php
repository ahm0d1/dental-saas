<?php

namespace App\Policies;

use App\Models\Invoice;
use App\Models\Refund;
use App\Models\User;
use App\Support\Roles\ClinicPermissionGate;

class RefundPolicy
{
    public function __construct(private readonly ClinicPermissionGate $gate) {}

    public function viewAny(User $user): bool
    {
        return $this->gate->allows($user, 'invoice:refund');
    }

    public function view(User $user, Refund $refund): bool
    {
        return $user->tenant_id === $refund->tenant_id
            && $this->gate->allows($user, 'invoice:refund');
    }

    public function create(User $user, Invoice $invoice): bool
    {
        return $user->tenant_id === $invoice->tenant_id
            && $this->gate->allows($user, 'invoice:refund');
    }

    public function update(User $user, Refund $refund): bool
    {
        return false;
    }

    public function delete(User $user, Refund $refund): bool
    {
        return false;
    }
}
