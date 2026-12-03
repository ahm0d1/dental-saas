<?php

namespace App\Http\Requests\Admin;

use App\Models\Tenant;
use Illuminate\Http\UploadedFile;
use Illuminate\Validation\Rule;
use Illuminate\Validation\Validator;

class UpdatePrescriptionTemplateRequest extends AdminFormRequest
{
    protected function prepareForValidation(): void
    {
        $layout = $this->input('layout');

        if (! is_string($layout)) {
            return;
        }

        $decoded = json_decode($layout, true);

        if (is_array($decoded)) {
            $this->merge(['layout' => $decoded]);
        }
    }

    public function rules(): array
    {
        return [
            'letterhead' => ['nullable', 'file', 'max:5120', 'mimetypes:image/png,image/jpeg', 'dimensions:max_width=5000,max_height=7000'],
            'layout' => ['required', 'array'],
            'layout.top' => ['required', 'numeric', 'min:0', 'max:100'],
            'layout.left' => ['required', 'numeric', 'min:0', 'max:100'],
            'layout.width' => ['required', 'numeric', 'min:0', 'max:100'],
            'layout.height' => ['required', 'numeric', 'min:0', 'max:100'],
            'layout.name' => ['nullable', 'array'],
            'layout.date' => ['nullable', 'array'],
            ...$this->slotRules('name'),
            ...$this->slotRules('date'),
        ];
    }

    public function withValidator(Validator $validator): void
    {
        $validator->after(function (Validator $validator): void {
            $layout = $this->input('layout');
            $file = $this->file('letterhead');

            if ($file instanceof UploadedFile) {
                $mime = $file->getMimeType();

                if (! in_array($mime, ['image/png', 'image/jpeg'], true)) {
                    $validator->errors()->add('letterhead', 'The letterhead must be a PNG or JPEG image.');
                }
            } else {
                $tenant = $this->route('tenant');
                $stored = $tenant instanceof Tenant ? $tenant->prescription_letterhead_path : null;

                if (! is_string($stored) || $stored === '') {
                    $validator->errors()->add('letterhead', 'A letterhead image is required.');
                }
            }

            if (! is_array($layout)) {
                return;
            }

            foreach (['top', 'left', 'width', 'height'] as $key) {
                if (! isset($layout[$key]) || ! is_numeric($layout[$key])) {
                    return;
                }
            }

            if ((float) $layout['left'] + (float) $layout['width'] > 100) {
                $validator->errors()->add('layout.width', 'The layout must stay inside the letterhead.');
            }

            if ((float) $layout['top'] + (float) $layout['height'] > 100) {
                $validator->errors()->add('layout.height', 'The layout must stay inside the letterhead.');
            }

            $this->assertSlotInsideLetterhead($validator, $layout, 'name');
            $this->assertSlotInsideLetterhead($validator, $layout, 'date');
        });
    }

    /**
     * @return array<string, list<mixed>>
     */
    private function slotRules(string $slot): array
    {
        $prefix = 'layout.'.$slot;
        $required = Rule::requiredIf(fn (): bool => is_array($this->input($prefix)));

        return [
            $prefix.'.top' => [$required, 'numeric', 'min:0', 'max:100'],
            $prefix.'.left' => [$required, 'numeric', 'min:0', 'max:100'],
            $prefix.'.width' => [$required, 'numeric', 'min:0', 'max:100'],
        ];
    }

    /**
     * @param  array<string, mixed>  $layout
     */
    private function assertSlotInsideLetterhead(Validator $validator, array $layout, string $slot): void
    {
        if (! array_key_exists($slot, $layout) || $layout[$slot] === null || ! is_array($layout[$slot])) {
            return;
        }

        $value = $layout[$slot];

        foreach (['top', 'left', 'width'] as $key) {
            if (! isset($value[$key]) || ! is_numeric($value[$key])) {
                return;
            }
        }

        if ((float) $value['left'] + (float) $value['width'] > 100) {
            $validator->errors()->add('layout.'.$slot.'.width', 'The layout must stay inside the letterhead.');
        }

        if ((float) $value['top'] > 100) {
            $validator->errors()->add('layout.'.$slot.'.top', 'The layout must stay inside the letterhead.');
        }
    }
}
