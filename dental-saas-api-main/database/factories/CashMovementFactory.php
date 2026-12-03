<?php

namespace Database\Factories;

use App\Enums\CashMovementType;
use App\Models\CashMovement;
use App\Models\User;
use Illuminate\Database\Eloquent\Factories\Factory;

/**
 * @extends Factory<CashMovement>
 */
class CashMovementFactory extends Factory
{
    protected $model = CashMovement::class;

    public function definition(): array
    {
        return [
            'type' => CashMovementType::OWNER_WITHDRAWAL,
            'amount' => 500,
            'notes' => null,
            'created_by' => User::factory()->owner(),
        ];
    }
}
