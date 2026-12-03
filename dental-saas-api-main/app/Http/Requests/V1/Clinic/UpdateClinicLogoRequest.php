<?php

namespace App\Http\Requests\V1\Clinic;

use Illuminate\Foundation\Http\FormRequest;
use Illuminate\Http\UploadedFile;
use LogicException;

class UpdateClinicLogoRequest extends FormRequest
{
    public function authorize(): bool
    {
        return true;
    }

    public function rules(): array
    {
        return [
            'logo' => ['required', 'file', 'max:2048', 'mimes:png,jpg,jpeg,webp', 'mimetypes:image/png,image/jpeg,image/webp'],
        ];
    }

    public function logoStorageExtension(): string
    {
        $file = $this->file('logo');
        if (! $file instanceof UploadedFile) {
            throw new LogicException('Logo file is missing despite validation.');
        }

        $mime = $file->getMimeType();

        return match ($mime) {
            'image/png' => 'png',
            'image/jpeg' => 'jpg',
            'image/webp' => 'webp',
            null => throw new LogicException('Logo file has no detectable MIME type.'),
            default => throw new LogicException('Unsupported logo MIME type: '.$mime),
        };
    }
}
