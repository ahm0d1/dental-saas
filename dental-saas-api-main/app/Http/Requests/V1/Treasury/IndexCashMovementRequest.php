<?php

namespace App\Http\Requests\V1\Treasury;

use Illuminate\Foundation\Http\FormRequest;

/**
 * Access depends on the date, so CashMovementPolicy::viewDay is checked in the controller.
 */
class IndexCashMovementRequest extends FormRequest
{
    public function authorize(): bool
    {
        return true;
    }

    public function rules(): array
    {
        return [
            'date' => ['nullable', 'date_format:Y-m-d'],
        ];
    }
}
