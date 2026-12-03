<?php

namespace App\Http\Resources\V1;

use App\Models\Prescription;
use App\Support\MediaStorage;
use Illuminate\Http\Request;
use Illuminate\Http\Resources\Json\JsonResource;

/**
 * @mixin Prescription
 */
class PrescriptionResource extends JsonResource
{
    public function toArray(Request $request): array
    {
        return [
            'id' => $this->id,
            'patient_id' => $this->patient_id,
            'doctor_id' => $this->doctor_id,
            'doctor_name' => $this->doctor->name,
            'appointment_id' => $this->appointment_id,
            'notes' => $this->notes,
            'temporary_url' => $this->temporaryUrl(),
            'items' => PrescriptionItemResource::collection($this->items),
            'created_at' => $this->created_at?->toISOString(),
            'updated_at' => $this->updated_at?->toISOString(),
        ];
    }

    private function temporaryUrl(): ?string
    {
        return MediaStorage::temporaryUrl($this->image_path);
    }
}
