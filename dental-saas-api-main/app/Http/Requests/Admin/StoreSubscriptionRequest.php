<?php

namespace App\Http\Requests\Admin;

use App\Enums\BillingCycle;
use App\Enums\SubscriptionPlan;
use App\Enums\SubscriptionStatus;
use App\Models\AdminUser;
use App\Support\Validation\MoneyAmountRules;
use Illuminate\Contracts\Validation\ValidationRule;
use Illuminate\Foundation\Http\FormRequest;
use Illuminate\Validation\Rule;

class StoreSubscriptionRequest extends FormRequest
{
    /**
     * Determine if the user is authorized to make this request.
     */
    public function authorize(): bool
    {
        return $this->user() instanceof AdminUser;
    }

    /**
     * Get the validation rules that apply to the request.
     *
     * @return array<string, ValidationRule|array<mixed>|string>
     */
    public function rules(): array
    {
        return [
            'tenant_id' => ['required', 'string', 'exists:tenants,id'],
            'plan_type' => ['required', Rule::enum(SubscriptionPlan::class)],
            'amount' => ['nullable', ...MoneyAmountRules::twoDecimalBase(), 'required_with:billing_cycle'],
            'billing_cycle' => ['nullable', Rule::enum(BillingCycle::class), 'required_with:amount'],
            'status' => ['required', Rule::enum(SubscriptionStatus::class)],
            'start_date' => ['required', 'date'],
            'end_date' => ['required', 'date', 'after_or_equal:start_date'],
            'notes' => ['nullable', 'string', 'max:1000'],
        ];
    }
}
