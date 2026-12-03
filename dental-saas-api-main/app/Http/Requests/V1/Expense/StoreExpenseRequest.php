<?php

namespace App\Http\Requests\V1\Expense;

use App\Enums\ExpenseCategory;
use App\Enums\PaymentMethod;
use Illuminate\Foundation\Http\FormRequest;
use Illuminate\Validation\Rule;

class StoreExpenseRequest extends FormRequest
{
    public function authorize(): bool
    {
        // clinic.permission:expense:create on the route is the gate for this action.
        return true;
    }

    public function rules(): array
    {
        return [
            'category' => ['required', 'string', Rule::enum(ExpenseCategory::class)],
            'title' => ['nullable', 'string', 'max:255'],
            'amount' => ['required', 'integer', 'min:1', 'max:99999999'],
            'method' => ['nullable', 'string', Rule::enum(PaymentMethod::class)->except([PaymentMethod::OTHER])],
            'notes' => ['nullable', 'string', 'max:1000'],
        ];
    }
}
