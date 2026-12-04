<?php

namespace App\Http\Requests\V1\Inventory;

use App\Models\InventoryItem;
use App\Models\InventoryTransaction;
use Illuminate\Foundation\Http\FormRequest;
use Illuminate\Validation\Rule;

class StoreInventoryTransactionRequest extends FormRequest
{
    public function authorize(): bool
    {
        return $this->user()->can('create', [InventoryTransaction::class, $this->route('inventoryItem')]);
    }

    public function rules(): array
    {
        return [
            // The item comes from the route. A body value is optional, but must name the same item.
            'inventory_item_id' => ['sometimes', 'uuid', Rule::in([$this->route('inventoryItem')?->id])],
            'type' => ['required', 'string', 'in:in,out'],
            'quantity' => ['required', 'numeric', 'min:0.01', 'max:'.InventoryItem::MAX_QUANTITY, 'decimal:0,2'],
            'reason' => ['nullable', 'string', 'max:255'],
        ];
    }

    public function messages(): array
    {
        return [
            'inventory_item_id.in' => __('inventory.item_mismatch'),
        ];
    }
}
