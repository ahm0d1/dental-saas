<?php

namespace Database\Factories;

use App\Models\CashClosing;
use Illuminate\Database\Eloquent\Factories\Factory;

/**
 * @extends Factory<CashClosing>
 */
class CashClosingFactory extends Factory
{
    protected $model = CashClosing::class;

    public function definition(): array
    {
        return [
            'business_date' => now()->toDateString(),
            'opening_cash' => 0,
            'expected_cash' => 0,
            'auto_closed' => true,
            'closed_at' => now(),
        ];
    }
}
