<?php

namespace App\Http\Requests\V1\Clinic;

use Illuminate\Foundation\Http\FormRequest;

class UpdateClinicBrandingRequest extends FormRequest
{
    public function authorize(): bool
    {
        return true;
    }

    public function rules(): array
    {
        return [
            'logo_needs_light_bg' => ['required', 'boolean'],
        ];
    }
}
