<?php

namespace App\Http\Requests\V1\Payment;

use App\Enums\PaymentMethod;
use App\Models\Payment;
use App\Models\User;
use App\Support\Roles\ClinicPermissionGate;
use App\Support\Validation\MoneyAmountRules;
use Illuminate\Foundation\Http\FormRequest;
use Illuminate\Validation\Rule;

/**
 * Input shape only. Balance rules run in PaymentService under the invoice row lock.
 */
class StorePaymentRequest extends FormRequest
{
    public function authorize(): bool
    {
        if (! $this->user()->can('create', [Payment::class, $this->route('invoice')])) {
            return false;
        }

        return ! $this->hasDeduction() || app(ClinicPermissionGate::class)->allows($this->actor(), 'payment:deduct');
    }

    /**
     * authorize() runs before rules(); a non-numeric value is left to rules() to reject.
     */
    private function hasDeduction(): bool
    {
        $deduct = $this->input('deduct_amount');

        return is_numeric($deduct) && bccomp((string) $deduct, '0', 2) === 1;
    }

    public function rules(): array
    {
        return [
            'amount' => ['required', ...MoneyAmountRules::twoDecimalBase()],
            'deduct_amount' => ['nullable', ...MoneyAmountRules::twoDecimalBase()],
            'deduct_reason' => ['nullable', 'string', 'max:500'],
            'method' => ['required', 'string', Rule::enum(PaymentMethod::class)->except([PaymentMethod::OTHER])],
            'notes' => ['nullable', 'string', 'max:500'],
        ];
    }

    private function actor(): User
    {
        /** @var User $user */
        $user = $this->user();

        return $user;
    }
}
