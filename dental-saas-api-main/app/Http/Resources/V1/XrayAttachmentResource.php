<?php

namespace App\Http\Resources\V1;

use App\Models\XrayAttachment;
use App\Support\MediaStorage;
use Illuminate\Http\Request;
use Illuminate\Http\Resources\Json\JsonResource;

/**
 * @mixin XrayAttachment
 */
class XrayAttachmentResource extends JsonResource
{
    /**
     * @return array<string, mixed>
     */
    public function toArray(Request $request): array
    {
        return [
            'id' => $this->id,
            'patient_id' => $this->patient_id,
            'appointment_id' => $this->appointment_id,
            'file_type' => $this->file_type,
            'temporary_url' => $this->temporaryUrl(),
            'uploaded_by' => $this->uploaded_by,
            'created_at' => $this->created_at,
            'updated_at' => $this->updated_at,
        ];
    }

    private function temporaryUrl(): ?string
    {
        return MediaStorage::temporaryUrl($this->file_url);
    }
}
