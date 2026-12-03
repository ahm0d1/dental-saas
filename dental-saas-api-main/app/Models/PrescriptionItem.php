<?php

namespace App\Models;

use App\Models\Concerns\BelongsToTenant;
use Illuminate\Database\Eloquent\Concerns\HasUuids;
use Illuminate\Database\Eloquent\Factories\HasFactory;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;
use Illuminate\Support\Carbon;

/**
 * Snapshot of one prescribed medicine. Display values live on this row.
 *
 * @property string $id
 * @property string $tenant_id
 * @property string $prescription_id
 * @property string|null $medicine_id
 * @property string $name
 * @property string|null $dose
 * @property string|null $frequency
 * @property string|null $duration
 * @property string|null $instructions
 * @property int $sort_order
 * @property Carbon|null $created_at
 * @property Carbon|null $updated_at
 * @property-read Prescription $prescription
 * @property-read Medicine|null $medicine
 */
class PrescriptionItem extends Model
{
    use BelongsToTenant, HasFactory, HasUuids;

    protected $fillable = [
        'prescription_id',
        'medicine_id',
        'name',
        'dose',
        'frequency',
        'duration',
        'instructions',
        'sort_order',
    ];

    protected function casts(): array
    {
        return [
            'sort_order' => 'integer',
        ];
    }

    /**
     * @return BelongsTo<Prescription, $this>
     */
    public function prescription(): BelongsTo
    {
        return $this->belongsTo(Prescription::class);
    }

    /**
     * @return BelongsTo<Medicine, $this>
     */
    public function medicine(): BelongsTo
    {
        return $this->belongsTo(Medicine::class);
    }
}
