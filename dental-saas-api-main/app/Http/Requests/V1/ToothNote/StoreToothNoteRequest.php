<?php

namespace App\Http\Requests\V1\ToothNote;

use App\Models\Patient;
use App\Models\PatientTreatmentTooth;
use App\Models\ToothNote;
use Closure;
use Illuminate\Foundation\Http\FormRequest;

class StoreToothNoteRequest extends FormRequest
{
    public function authorize(): bool
    {
        $patient = $this->route('patient');

        return $patient instanceof Patient
            && (bool) $this->user()?->can('create', [ToothNote::class, $patient]);
    }

    protected function prepareForValidation(): void
    {
        if ($this->has('body') && is_string($this->input('body'))) {
            $this->merge([
                'body' => trim($this->input('body')),
            ]);
        }
    }

    /**
     * @return array<string, mixed>
     */
    public function rules(): array
    {
        return [
            'patient_treatment_tooth_id' => [
                'required',
                'uuid',
                'bail',
                function (string $attribute, mixed $value, Closure $fail): void {
                    if (! is_string($value)) {
                        $fail("The selected {$attribute} is invalid.");

                        return;
                    }

                    $patient = $this->route('patient');
                    $tooth = PatientTreatmentTooth::query()->with('treatment')->find($value);

                    if (
                        ! $patient instanceof Patient
                        || $tooth === null
                        || (string) $tooth->treatment->patient_id !== (string) $patient->id
                    ) {
                        $fail("The selected {$attribute} is invalid.");
                    }
                },
            ],
            'body' => ['required', 'string', 'max:2000'],
        ];
    }
}
