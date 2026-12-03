<?php

namespace App\Http\Requests\V1\Prescription;

use App\Models\Patient;
use App\Models\Prescription;
use App\Support\Tenancy\CurrentTenant;
use Illuminate\Foundation\Http\FormRequest;
use Illuminate\Validation\Rule;

class StorePrescriptionRequest extends FormRequest
{
    public function authorize(): bool
    {
        return $this->user()->can('create', Prescription::class);
    }

    protected function prepareForValidation(): void
    {
        $this->trimItemNames();
    }

    public function rules(): array
    {
        return $this->prescriptionRules($this->patientId());
    }

    /**
     * @return array<string, mixed>
     */
    protected function prescriptionRules(string $patientId): array
    {
        $tenantId = app(CurrentTenant::class)->id();

        return [
            'doctor_id' => ['prohibited'],
            'appointment_id' => [
                'nullable',
                'uuid',
                Rule::exists('appointments', 'id')
                    ->where('tenant_id', $tenantId)
                    ->where('patient_id', $patientId),
            ],
            'notes' => ['nullable', 'string', 'max:5000'],
            'items' => ['required', 'array', 'min:1', 'max:30'],
            'items.*.medicine_id' => [
                'nullable',
                'uuid',
                Rule::exists('medicines', 'id')->where('tenant_id', $tenantId),
            ],
            'items.*.name' => ['required', 'string', 'max:255'],
            'items.*.dose' => ['nullable', 'string', 'max:255'],
            'items.*.frequency' => ['nullable', 'string', 'max:255'],
            'items.*.duration' => ['nullable', 'string', 'max:255'],
            'items.*.instructions' => ['nullable', 'string', 'max:5000'],
        ];
    }

    protected function patientId(): string
    {
        $patient = $this->route('patient');

        return $patient instanceof Patient
            ? $patient->id
            : '00000000-0000-0000-0000-000000000000';
    }

    protected function trimItemNames(): void
    {
        $items = $this->input('items');

        if (! is_array($items)) {
            return;
        }

        foreach ($items as $index => $item) {
            if (is_array($item) && isset($item['name']) && is_string($item['name'])) {
                $items[$index]['name'] = trim($item['name']);
            }
        }

        $this->merge(['items' => $items]);
    }
}
