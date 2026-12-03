<?php

namespace App\Http\Requests\V1\Invoice;

use App\Models\InvoiceItem;
use App\Support\Tenancy\CurrentTenant;
use App\Support\Validation\MoneyAmountRules;
use Illuminate\Foundation\Http\FormRequest;
use Illuminate\Validation\Rule;

class UpdateInvoiceItemRequest extends FormRequest
{
    public function authorize(): bool
    {
        if (! $this->user()->can('update', $this->route('item'))) {
            return false;
        }

        /** @var InvoiceItem $item */
        $item = $this->route('item');
        $treatmentId = $this->input('patient_treatment_id', $item->patient_treatment_id);

        if ($this->has('price') && empty($treatmentId) && $this->submittedPriceDiffers($item)) {
            return $this->user()->can('canChangePrice');
        }

        return true;
    }

    /**
     * authorize() runs before rules(), so the raw input may not be a number.
     * Anything that is not a plain decimal is left to rules() to reject with a 422.
     */
    private function submittedPriceDiffers(InvoiceItem $item): bool
    {
        $price = $this->input('price');

        if (! is_scalar($price) || preg_match('/^\d+(\.\d{1,2})?$/', (string) $price) !== 1) {
            return false;
        }

        return bccomp((string) $price, (string) $item->price, 2) !== 0;
    }

    public function rules(): array
    {
        return [
            'patient_treatment_id' => [
                'sometimes',
                'nullable',
                'uuid',
                Rule::exists('patient_treatments', 'id')->where('tenant_id', app(CurrentTenant::class)->id()),
            ],
            'description' => ['nullable', 'string', 'max:500'],
            'price' => ['sometimes', 'nullable', ...MoneyAmountRules::twoDecimalBase()],
            'quantity' => ['sometimes', 'required', 'integer', 'min:1'],
        ];
    }

    public function withValidator($validator): void
    {
        $validator->after(function ($validator) {
            /** @var InvoiceItem $item */
            $item = $this->route('item');
            $treatmentId = $this->input('patient_treatment_id', $item->patient_treatment_id);

            if (! empty($treatmentId)) {
                return;
            }

            if ($this->has('price') && $this->input('price') === null) {
                $validator->errors()->add('price', 'Price is required when no treatment is selected.');
            }
        });
    }
}
