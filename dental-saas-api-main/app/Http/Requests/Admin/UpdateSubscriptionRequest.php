<?php

namespace App\Http\Requests\Admin;

use App\Enums\BillingCycle;
use App\Enums\SubscriptionPlan;
use App\Enums\SubscriptionStatus;
use App\Models\AdminUser;
use App\Models\Subscription;
use App\Support\Validation\MoneyAmountRules;
use Illuminate\Contracts\Validation\ValidationRule;
use Illuminate\Foundation\Http\FormRequest;
use Illuminate\Support\Carbon;
use Illuminate\Validation\Rule;
use Illuminate\Validation\Validator;
use Throwable;

class UpdateSubscriptionRequest extends FormRequest
{
    /**
     * Determine if the user is authorized to make this request.
     */
    public function authorize(): bool
    {
        return $this->user() instanceof AdminUser;
    }

    /**
     * A subscription stays with its clinic. An older free-text plan passes unchanged;
     * a new plan value must be one of the plans sold today.
     *
     * @return array<string, ValidationRule|array<mixed>|string>
     */
    public function rules(): array
    {
        $plan = $this->keepsCurrentPlan()
            ? ['sometimes', 'required', 'string']
            : ['sometimes', 'required', Rule::enum(SubscriptionPlan::class)];

        return [
            'tenant_id' => ['prohibited'],
            'plan_type' => $plan,
            'amount' => ['sometimes', 'nullable', ...MoneyAmountRules::twoDecimalBase()],
            'billing_cycle' => ['sometimes', 'nullable', Rule::enum(BillingCycle::class)],
            'status' => ['sometimes', 'required', Rule::enum(SubscriptionStatus::class)],
            'start_date' => ['sometimes', 'required', 'date'],
            'end_date' => ['sometimes', 'required', 'date'],
            'notes' => ['sometimes', 'nullable', 'string', 'max:1000'],
        ];
    }

    /**
     * Checks against the stored row for fields the request leaves out:
     * end on or after start, and amount with billing cycle (both or neither).
     *
     * @return list<callable(Validator): void>
     */
    public function after(): array
    {
        return [
            function (Validator $validator): void {
                $subscription = $this->subscription();

                if ($subscription === null || $validator->errors()->isNotEmpty()) {
                    return;
                }

                $start = $this->dateOrNull($this->has('start_date') ? $this->input('start_date') : $subscription->start_date);
                $end = $this->dateOrNull($this->has('end_date') ? $this->input('end_date') : $subscription->end_date);

                if ($start !== null && $end !== null && $end->lt($start)) {
                    $validator->errors()->add('end_date', __('validation.after_or_equal', [
                        'attribute' => $validator->getDisplayableAttribute('end_date'),
                        'date' => $validator->getDisplayableAttribute('start_date'),
                    ]));
                }

                $amount = $this->has('amount') ? $this->input('amount') : $subscription->amount;
                $cycle = $this->has('billing_cycle') ? $this->input('billing_cycle') : $subscription->billing_cycle;

                if (($amount === null || $amount === '') !== ($cycle === null || $cycle === '')) {
                    $field = ($amount === null || $amount === '') ? 'amount' : 'billing_cycle';
                    $validator->errors()->add($field, __('validation.required', ['attribute' => $validator->getDisplayableAttribute($field)]));
                }
            },
        ];
    }

    private function keepsCurrentPlan(): bool
    {
        $subscription = $this->subscription();

        return $subscription !== null && $this->input('plan_type') === $subscription->plan_type;
    }

    private function subscription(): ?Subscription
    {
        $subscription = $this->route('subscription');

        return $subscription instanceof Subscription ? $subscription : null;
    }

    private function dateOrNull(mixed $value): ?Carbon
    {
        if ($value instanceof Carbon) {
            return $value->copy()->startOfDay();
        }

        if (! is_string($value) || $value === '') {
            return null;
        }

        try {
            return Carbon::parse($value)->startOfDay();
        } catch (Throwable) {
            return null;
        }
    }
}
