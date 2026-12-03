<?php

namespace App\Http\Requests\V1\Payment;

use App\Enums\PaymentMethod;
use App\Models\Payment;
use App\Models\User;
use App\Support\Roles\ClinicPermissionGate;
use App\Support\Validation\MoneyAmountRules;
use Illuminate\Foundation\Http\FormRequest;
use Illuminate\Validation\Rule;
use Illuminate\Validation\Rules\Enum;

/**
 * Input shape only. Balance rules run in PaymentService under the invoice row lock.
 * deduct_amount is a NOT NULL column, so null is rejected instead of reaching the database.
 * paid_at is not editable: it is the time the payment was recorded (business_date is its treasury day).
 */
class UpdatePaymentRequest extends FormRequest
{
    public function authorize(): bool
    {
        if (! $this->user()->can('update', $this->route('payment'))) {
            return false;
        }

        return ! $this->changesDeduction() || app(ClinicPermissionGate::class)->allows($this->actor(), 'payment:deduct');
    }

    /**
     * authorize() runs before rules(); a non-numeric value is left to rules() to reject.
     */
    private function changesDeduction(): bool
    {
        /** @var Payment $payment */
        $payment = $this->route('payment');
        $deduct = $this->input('deduct_amount');

        return is_numeric($deduct) && bccomp((string) $deduct, (string) $payment->deduct_amount, 2) !== 0;
    }

    public function rules(): array
    {
        return [
            'amount' => ['sometimes', 'required', ...MoneyAmountRules::twoDecimalBase()],
            'deduct_amount' => ['sometimes', 'required', ...MoneyAmountRules::twoDecimalBase()],
            'deduct_reason' => ['nullable', 'string', 'max:500'],
            'method' => ['sometimes', 'required', 'string', $this->methodRule()],
            'notes' => ['nullable', 'string', 'max:500'],
        ];
    }

    /**
     * "other" is only for old rows: a payment already recorded as "other" may keep it, no payment may switch to it.
     */
    private function methodRule(): Enum
    {
        /** @var Payment $payment */
        $payment = $this->route('payment');
        $rule = Rule::enum(PaymentMethod::class);

        return $payment->method === PaymentMethod::OTHER->value ? $rule : $rule->except([PaymentMethod::OTHER]);
    }

    private function actor(): User
    {
        /** @var User $user */
        $user = $this->user();

        return $user;
    }
}
