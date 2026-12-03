<?php

namespace App\Http\Requests\V1\Medicine;

use App\Models\Medicine;
use Illuminate\Foundation\Http\FormRequest;

class IndexMedicineRequest extends FormRequest
{
    public function authorize(): bool
    {
        return $this->user()->can('viewAny', Medicine::class);
    }

    public function rules(): array
    {
        return [
            'search' => ['sometimes', 'nullable', 'string', 'max:100'],
            'is_active' => ['sometimes', 'boolean'],
            'per_page' => ['sometimes', 'integer', 'min:1', 'max:100'],
            'page' => ['sometimes', 'integer', 'min:1'],
        ];
    }
}
