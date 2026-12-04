<?php

namespace App\Rules;

use App\Models\InventoryItem;
use Closure;
use Illuminate\Contracts\Validation\ValidationRule;

/**
 * Item names are unique per clinic, inactive items included (unique tenant_id + name).
 * A name held by an inactive item gets its own message, so the owner reactivates it
 * instead of hitting a "taken" name that is not in the default list.
 */
class UniqueInventoryItemName implements ValidationRule
{
    public function __construct(private readonly ?string $ignoreId = null) {}

    public function validate(string $attribute, mixed $value, Closure $fail): void
    {
        $existing = InventoryItem::query()
            ->where('name', $value)
            ->when($this->ignoreId !== null, fn ($query) => $query->whereKeyNot($this->ignoreId))
            ->first(['id', 'is_active']);

        if ($existing === null) {
            return;
        }

        $fail($existing->is_active ? __('inventory.name_taken') : __('inventory.name_taken_inactive'));
    }
}
