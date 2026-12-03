<?php

namespace App\Http\Requests\V1\Treasury;

use App\Support\Validation\MoneyAmountRules;
use Illuminate\Foundation\Http\FormRequest;

/**
 * Blind count when handing the drawer over or receiving it. Access is checked in the controller.
 */
class CashHandoverCountRequest extends FormRequest
{
    public function authorize(): bool
    {
        return true;
    }

    public function rules(): array
    {
        return [
            'counted_cash' => ['required', ...MoneyAmountRules::twoDecimalBase()],
            'notes' => ['nullable', 'string', 'max:1000'],
        ];
    }
}
