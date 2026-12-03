<?php

namespace Database\Factories;

use App\Models\Prescription;
use App\Models\PrescriptionItem;
use App\Models\Tenant;
use Illuminate\Database\Eloquent\Factories\Factory;

/**
 * @extends Factory<PrescriptionItem>
 */
class PrescriptionItemFactory extends Factory
{
    protected $model = PrescriptionItem::class;

    public function definition(): array
    {
        return [
            'tenant_id' => Tenant::factory(),
            'prescription_id' => Prescription::factory(),
            'medicine_id' => null,
            'name' => 'Amoxicillin',
            'dose' => '500 mg',
            'frequency' => '3 times a day',
            'duration' => '5 days',
            'instructions' => null,
            'sort_order' => 0,
        ];
    }
}
