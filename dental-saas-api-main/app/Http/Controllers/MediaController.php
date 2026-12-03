<?php

namespace App\Http\Controllers;

use App\Support\MediaStorage;
use Illuminate\Support\Facades\Storage;
use Symfony\Component\HttpFoundation\StreamedResponse;

class MediaController extends Controller
{
    /**
     * Streams one private uploaded file from the local "media" disk.
     *
     * The route carries the "signed" middleware, so the HMAC and the 15-minute
     * expiry have already been checked: knowing the path is not enough to read
     * a patient's x-ray or prescription.
     */
    public function __invoke(string $path): StreamedResponse
    {
        $disk = Storage::disk(MediaStorage::DISK);

        abort_unless($disk->exists($path), 404);

        return $disk->response($path, null, [
            'Cache-Control' => 'private, max-age=300',
            'X-Content-Type-Options' => 'nosniff',
        ]);
    }
}
