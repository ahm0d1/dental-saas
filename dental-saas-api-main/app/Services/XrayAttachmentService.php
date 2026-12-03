<?php

namespace App\Services;

use App\Models\Patient;
use App\Models\User;
use App\Models\XrayAttachment;
use App\Support\MediaStorage;
use Illuminate\Http\UploadedFile;
use Illuminate\Support\Facades\Storage;
use Illuminate\Support\Str;

class XrayAttachmentService
{
    public function store(
        Patient $patient,
        UploadedFile $file,
        User $user,
        ?string $appointmentId = null,
    ): XrayAttachment {
        $extension = strtolower($file->getClientOriginalExtension()
            ?: $file->guessExtension()
            ?: 'bin');

        $path = sprintf(
            'xrays/%s/%s/%s.%s',
            $patient->tenant_id,
            $patient->id,
            Str::uuid(),
            $extension,
        );

        Storage::disk(MediaStorage::DISK)->put($path, fopen($file->getRealPath(), 'r'), [
            'ContentType' => $file->getMimeType() ?: $file->getClientMimeType(),
        ]);

        $attachment = new XrayAttachment([
            'appointment_id' => $appointmentId,
            'file_url' => $path,
            'file_type' => $file->getMimeType() ?: $file->getClientMimeType(),
            'uploaded_by' => $user->id,
        ]);
        $patient->xrayAttachments()->save($attachment);

        return $attachment;
    }

    public function delete(XrayAttachment $attachment): void
    {
        $this->deleteStoredObject($attachment->file_url);
        $attachment->delete();
    }

    private function deleteStoredObject(string $storedPath): void
    {
        $path = MediaStorage::key($storedPath);

        if ($path !== null && Storage::disk(MediaStorage::DISK)->exists($path)) {
            Storage::disk(MediaStorage::DISK)->delete($path);
        }
    }
}
