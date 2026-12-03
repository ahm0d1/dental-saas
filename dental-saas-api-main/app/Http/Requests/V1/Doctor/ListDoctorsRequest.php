<?php

namespace App\Http\Requests\V1\Doctor;

use App\Support\WorkingDay;
use Illuminate\Foundation\Http\FormRequest;
use Illuminate\Validation\Rule;

class ListDoctorsRequest extends FormRequest
{
    public function authorize(): bool
    {
        return true;
    }

    public function rules(): array
    {
        return [
            'day' => ['sometimes', 'string', Rule::in(WorkingDay::values())],
        ];
    }

    /**
     * Doctors who work on this day are listed first.
     */
    public function day(): ?string
    {
        return $this->validated('day');
    }
}
