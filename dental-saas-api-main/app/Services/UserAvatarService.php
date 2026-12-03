<?php

namespace App\Services;

use App\Models\User;
use App\Support\MediaStorage;
use Illuminate\Http\UploadedFile;
use Illuminate\Support\Facades\Storage;
use Illuminate\Support\Str;

class UserAvatarService
{
    /**
     * Upload first, then save the URL, then delete the old file.
     * A failure at any step leaves the user with a working photo.
     */
    public function store(User $user, UploadedFile $file): User
    {
        $previousUrl = $user->avatar_url;

        $extension = strtolower($file->getClientOriginalExtension() ?: $file->guessExtension() ?: 'jpg');
        $path = sprintf(
            'tenants/%s/users/%s/%s.%s',
            $user->tenant_id,
            $user->id,
            (string) Str::uuid(),
            $extension
        );

        Storage::disk('avatars')->put($path, fopen($file->getRealPath(), 'r'), [
            'ContentType' => $file->getMimeType() ?: $file->getClientMimeType(),
        ]);

        try {
            $user->update(['avatar_url' => Storage::disk('avatars')->url($path)]);
        } catch (\Throwable $e) {
            Storage::disk('avatars')->delete($path);

            throw $e;
        }

        $this->deleteStoredObject($previousUrl);

        return $user;
    }

    public function remove(User $user): User
    {
        $previousUrl = $user->avatar_url;

        $user->update(['avatar_url' => null]);
        $this->deleteStoredObject($previousUrl);

        return $user;
    }

    private function deleteStoredObject(?string $publicUrl): void
    {
        if (! $publicUrl) {
            return;
        }

        $path = MediaStorage::keyOn('avatars', $publicUrl);

        if ($path !== null && Storage::disk('avatars')->exists($path)) {
            Storage::disk('avatars')->delete($path);
        }
    }
}
