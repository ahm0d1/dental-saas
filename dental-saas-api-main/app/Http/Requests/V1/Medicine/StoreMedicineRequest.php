<?php

namespace App\Http\Requests\V1\Medicine;

use App\Models\Medicine;
use App\Support\Tenancy\CurrentTenant;
use Illuminate\Database\Query\Builder;
use Illuminate\Foundation\Http\FormRequest;
use Illuminate\Validation\Rule;

class StoreMedicineRequest extends FormRequest
{
    public function authorize(): bool
    {
        return $this->user()->can('create', Medicine::class);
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
        $tenantId = app(CurrentTenant::class)->id();

        return [
            'name' => [
                'required',
                'string',
                'max:255',
                Rule::unique('medicines', 'name')->where(function (Builder $query) use ($tenantId): void {
                    $query->where('tenant_id', $tenantId)
                        ->where('is_active', true);
                }),
            ],
            'default_dose' => ['nullable', 'string', 'max:255'],
            'default_frequency' => ['nullable', 'string', 'max:255'],
            'default_duration' => ['nullable', 'string', 'max:255'],
            'default_instructions' => ['nullable', 'string', 'max:5000'],
        ];
    }
}
