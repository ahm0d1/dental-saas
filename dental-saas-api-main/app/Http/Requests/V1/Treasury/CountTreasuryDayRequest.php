<?php

namespace App\Http\Requests\V1\Treasury;

use App\Support\Validation\MoneyAmountRules;
use Illuminate\Foundation\Http\FormRequest;

/**
 * Cash count of a closed day. Access is checked in the controller (it depends on the date).
 */
class CountTreasuryDayRequest extends FormRequest
{
    public function authorize(): bool
    {
        return true;
    }

    /**
     * @return array<string, mixed>
     */
    public function validationData(): array
    {
        return [...$this->all(), 'date' => $this->route('date')];
    }

    public function rules(): array
    {
        return [
            'date' => ['required', 'date_format:Y-m-d'],
            'counted_cash' => ['required', ...MoneyAmountRules::twoDecimalBase()],
            'notes' => ['nullable', 'string', 'max:1000'],
        ];
    }
}
