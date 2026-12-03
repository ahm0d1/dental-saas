<?php

namespace App\Http\Resources\V1;

use App\Models\ToothNote;
use Illuminate\Http\Request;
use Illuminate\Http\Resources\Json\JsonResource;

/**
 * @mixin ToothNote
 */
class ToothNoteResource extends JsonResource
{
    /**
     * @return array<string, mixed>
     */
    public function toArray(Request $request): array
    {
        /** @var ToothNote $note */
        $note = $this->resource;
        $user = $request->user();

        return [
            'id' => $note->id,
            'patient_treatment_tooth_id' => $note->patient_treatment_tooth_id,
            'tooth_number' => $note->tooth_number,
            'body' => $note->body,
            'created_by' => $note->createdBy === null ? null : [
                'id' => $note->createdBy->id,
                'name' => $note->createdBy->name,
            ],
            'created_at' => $note->created_at?->toISOString(),
            'updated_at' => $note->updated_at?->toISOString(),
            'can_delete' => $user !== null && $user->can('delete', $note),
        ];
    }
}
