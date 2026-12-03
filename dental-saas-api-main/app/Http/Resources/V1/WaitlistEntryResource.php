<?php

namespace App\Http\Resources\V1;

use App\Enums\WaitlistStatus;
use App\Models\TreatmentTemplate;
use App\Models\User;
use App\Models\WaitlistEntry;
use Illuminate\Http\Request;
use Illuminate\Http\Resources\Json\JsonResource;

/**
 * @mixin WaitlistEntry
 */
class WaitlistEntryResource extends JsonResource
{
    /**
     * @return array<string, mixed>
     */
    public function toArray(Request $request): array
    {
        return [
            'id' => $this->id,
            'patient' => $this->patientSummary(),
            'preferred_doctor' => $this->doctorSummary(),
            'treatment' => $this->treatmentSummary(),
            'date_from' => $this->date_from->toDateString(),
            'date_to' => $this->date_to?->toDateString(),
            'time_from' => $this->time_from,
            'time_to' => $this->time_to,
            'duration_minutes' => $this->duration_minutes,
            'status' => $this->status,
            'is_expired' => $this->status === WaitlistStatus::WAITING && $this->isExpired(),
            'appointment_id' => $this->appointment_id,
            'notes' => $this->notes,
            'created_at' => $this->created_at,
        ];
    }

    /**
     * @return array{id: string, full_name: string, phone: string|null, date_of_birth: string|null, age: int|null}
     */
    private function patientSummary(): array
    {
        $patient = $this->patient;

        return [
            'id' => $patient->id,
            'full_name' => $patient->full_name,
            'phone' => $patient->phone,
            'date_of_birth' => $patient->date_of_birth?->format('Y-m-d'),
            'age' => $patient->date_of_birth?->age,
        ];
    }

    /**
     * @return array{id: string, name: string}|null
     */
    private function doctorSummary(): ?array
    {
        $doctor = $this->preferredDoctor;
        if (! $doctor instanceof User) {
            return null;
        }

        return [
            'id' => $doctor->id,
            'name' => $doctor->name,
        ];
    }

    /**
     * @return array{id: string, name_ar: string, name_en: string|null, estimated_duration_minutes: int}|null
     */
    private function treatmentSummary(): ?array
    {
        $template = $this->treatmentTemplate;
        if (! $template instanceof TreatmentTemplate) {
            return null;
        }

        return [
            'id' => $template->id,
            'name_ar' => $template->name_ar,
            'name_en' => $template->name_en,
            'estimated_duration_minutes' => $template->estimated_duration_minutes,
        ];
    }
}
