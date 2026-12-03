<?php

namespace App\Http\Requests\V1\Treasury;

use Illuminate\Foundation\Http\FormRequest;

/**
 * Validates the {date} route segment. Access depends on the date and is checked in the controller.
 */
class ShowTreasuryDayRequest extends FormRequest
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
        return ['date' => $this->route('date')];
    }

    public function rules(): array
    {
        return [
            'date' => ['required', 'date_format:Y-m-d'],
        ];
    }
}
