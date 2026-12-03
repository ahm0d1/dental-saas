<?php

namespace App\Http\Requests\V1\Prescription;

use Illuminate\Foundation\Http\FormRequest;

class StorePrescriptionImageRequest extends FormRequest
{
    public function authorize(): bool
    {
        return $this->user()->can('uploadImage', $this->route('prescription'));
    }

    public function rules(): array
    {
        return [
            'image' => ['required', 'file', 'mimetypes:image/png', 'max:5120'],
        ];
    }
}
