<?php

namespace App\Http\Resources\V1;

use App\Models\CashMovement;
use App\Models\User;
use Illuminate\Http\Request;
use Illuminate\Http\Resources\Json\JsonResource;

/**
 * @mixin CashMovement
 */
class CashMovementResource extends JsonResource
{
    public function toArray(Request $request): array
    {
        return [
            'id' => $this->id,
            'business_date' => $this->business_date->format('Y-m-d'),
            'type' => $this->type->value,
            'direction' => $this->type->direction(),
            'amount' => (string) $this->amount,
            'notes' => $this->notes,
            'created_by' => $this->whenLoaded('creator', fn (?User $creator) => $creator ? [
                'id' => $creator->id,
                'name' => $creator->name,
            ] : null),
            'created_at' => $this->created_at?->toISOString(),
        ];
    }
}
