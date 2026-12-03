<?php

namespace App\Http\Requests\V1\Medicine;

use App\Support\Tenancy\CurrentTenant;
use Illuminate\Foundation\Http\FormRequest;
use Illuminate\Validation\Rule;

class UpdateMedicineRequest extends FormRequest
{
    public function authorize(): bool
    {
        return $this->user()->can('update', $this->route('medicine'));
    }

    protected function prepareForValidation(): void
    {
        if ($this->has('name') && is_string($this->input('name'))) {
            $this->merge([
                'name' => trim($this->input('name')),
            ]);
        }
    }

    public function rules(): array
    {
        return [
            'name' => [
                'sometimes',
                'required',
                'string',
                'max:255',
                Rule::unique('medicines', 'name')
                    ->where('tenant_id', app(CurrentTenant::class)->id())
                    ->ignore($this->route('medicine')),
            ],
            'default_dose' => ['sometimes', 'nullable', 'string', 'max:255'],
            'default_frequency' => ['sometimes', 'nullable', 'string', 'max:255'],
            'default_duration' => ['sometimes', 'nullable', 'string', 'max:255'],
            'default_instructions' => ['sometimes', 'nullable', 'string', 'max:5000'],
        ];
    }
}
