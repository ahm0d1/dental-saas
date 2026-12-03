<?php

namespace App\Http\Resources\V1;

use App\Models\Patient;
use Illuminate\Http\Request;
use Illuminate\Http\Resources\Json\JsonResource;

/**
 * @mixin Patient
 */
class PatientResource extends JsonResource
{
    /**
     * Transform the resource into an array.
     *
     * @return array<string, mixed>
     */
    public function toArray(Request $request): array
    {
        return [
            'id' => $this->id,
            'full_name' => $this->full_name,
            'phone' => $this->phone,
            // Set on the model only by the create/update flow when the phone looks unusual.
            'phone_warning' => $this->when(
                is_string($this->resource->getAttribute('phone_warning')) && $this->resource->getAttribute('phone_warning') !== '',
                fn () => $this->resource->getAttribute('phone_warning'),
            ),
            'date_of_birth' => $this->date_of_birth?->format('Y-m-d'),
            'age_years' => $this->age_years,
            'age' => $this->resolvedAge(),
            'gender' => $this->gender,
            'address' => $this->address,
            'whatsapp_opt_out' => $this->whatsapp_opt_in === false,
            'medical_history' => $request->user()?->can('viewMedicalHistory', Patient::class)
                ? $this->medical_history
                : null,
            'notes' => $request->user()?->can('viewMedicalHistory', Patient::class)
                ? $this->notes
                : null,
            'created_at' => $this->created_at,
            'updated_at' => $this->updated_at,
        ];
    }
}
