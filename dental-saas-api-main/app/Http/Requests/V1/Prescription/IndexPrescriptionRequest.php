<?php

namespace App\Http\Requests\V1\Prescription;

use App\Models\Prescription;
use Illuminate\Foundation\Http\FormRequest;

class IndexPrescriptionRequest extends FormRequest
{
    public function authorize(): bool
    {
        return $this->user()->can('viewAny', Prescription::class);
    }

    public function rules(): array
    {
        return [
            'per_page' => ['sometimes', 'integer', 'min:1', 'max:100'],
            'page' => ['sometimes', 'integer', 'min:1'],
        ];
    }
}
