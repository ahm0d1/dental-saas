<?php

namespace App\Http\Requests\V1\Patient;

use Illuminate\Contracts\Validation\ValidationRule;
use Illuminate\Foundation\Http\FormRequest;

class UpdatePatientRequest extends FormRequest
{
    /**
     * Determine if the user is authorized to make this request.
     */
    public function authorize(): bool
    {
        return true;
    }

    /**
     * Get the validation rules that apply to the request.
     *
     * @return array<string, ValidationRule|array<mixed>|string>
     */
    public function rules(): array
    {
        return [
            'full_name' => ['sometimes', 'required', 'string', 'max:255'],
            'phone' => [
                'sometimes',
                'required',
                'string',
                'digits_between:1,11',
            ],
            'date_of_birth' => ['sometimes', 'required', 'date', 'before_or_equal:today'],
            'gender' => ['sometimes', 'required', 'in:male,female'],
            'address' => ['sometimes', 'required', 'string', 'max:255'],
            'medical_history' => ['nullable', 'array'],
            'notes' => ['nullable', 'string'],
            'whatsapp_opt_out' => ['sometimes', 'boolean'],
        ];
    }
}
