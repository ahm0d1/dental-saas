<?php

namespace App\Http\Requests\V1\Inventory;

use App\Models\InventoryItem;
use App\Rules\UniqueInventoryItemName;
use Illuminate\Foundation\Http\FormRequest;

class UpdateInventoryItemRequest extends FormRequest
{
    public function authorize(): bool
    {
        return $this->user()->can('update', $this->route('inventoryItem'));
    }

    public function rules(): array
    {
        return [
            'name' => [
                'sometimes',
                'string',
                'max:255',
                new UniqueInventoryItemName($this->route('inventoryItem')?->id),
            ],
            'unit' => ['sometimes', 'string', 'max:50'],
            'cost_price' => ['sometimes', 'required', 'numeric', 'min:0', 'max:99999999.99'],
            'expiry_date' => ['nullable', 'date'],
            'supplier' => ['nullable', 'string', 'max:255'],
            'minimum_threshold' => ['nullable', 'numeric', 'min:0', 'max:'.InventoryItem::MAX_QUANTITY],
        ];
    }
}
