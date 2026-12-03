<?php

namespace App\Http\Requests\V1\Treasury;

use Illuminate\Foundation\Http\FormRequest;

/**
 * Owner review of a count or hand-over difference. Access is checked in the controller.
 */
class ReviewDifferenceRequest extends FormRequest
{
    public function authorize(): bool
    {
        return true;
    }

    public function rules(): array
    {
        return [
            'note' => ['nullable', 'string', 'max:1000'],
        ];
    }
}
