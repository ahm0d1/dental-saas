<?php

namespace App\Http\Requests\V1\Inventory;

use App\Models\InventoryItem;
use App\Rules\UniqueInventoryItemName;
use Illuminate\Foundation\Http\FormRequest;

class StoreInventoryItemRequest extends FormRequest
{
    public function authorize(): bool
    {
        return $this->user()->can('create', InventoryItem::class);
    }

    public function rules(): array
    {
        return [
            'name' => [
                'required',
                'string',
                'max:255',
                new UniqueInventoryItemName,
            ],
            'unit' => ['required', 'string', 'max:50'],
            'cost_price' => ['required', 'numeric', 'min:0', 'max:99999999.99'],
            'expiry_date' => ['nullable', 'date'],
            'supplier' => ['nullable', 'string', 'max:255'],
            'minimum_threshold' => ['nullable', 'numeric', 'min:0', 'max:'.InventoryItem::MAX_QUANTITY],
        ];
    }
}
