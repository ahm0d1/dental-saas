<?php

namespace App\Models;

use App\Enums\TreatmentToothStatus;
use App\Models\Concerns\BelongsToTenant;
use Illuminate\Database\Eloquent\Collection;
use Illuminate\Database\Eloquent\Concerns\HasUuids;
use Illuminate\Database\Eloquent\Factories\HasFactory;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;
use Illuminate\Database\Eloquent\Relations\HasMany;
use Illuminate\Support\Carbon;

/**
 * @property string $id
 * @property string $tenant_id
 * @property string $patient_treatment_id
 * @property string $tooth_number
 * @property TreatmentToothStatus $status
 * @property string $price
 * @property Carbon|null $completed_at
 * @property Carbon|null $created_at
 * @property Carbon|null $updated_at
 * @property-read PatientTreatment $treatment
 * @property-read Collection<int, ToothNote> $notes
 */
class PatientTreatmentTooth extends Model
{
    use BelongsToTenant, HasFactory, HasUuids;

    protected $fillable = [
        'patient_treatment_id',
        'tooth_number',
        'status',
        'price',
        'completed_at',
    ];

    protected function casts(): array
    {
        return [
            'status' => TreatmentToothStatus::class,
            'price' => 'decimal:2',
            'completed_at' => 'datetime',
        ];
    }

    /**
     * @return BelongsTo<PatientTreatment, $this>
     */
    public function treatment(): BelongsTo
    {
        return $this->belongsTo(PatientTreatment::class, 'patient_treatment_id');
    }

    /**
     * @return HasMany<ToothNote, $this>
     */
    public function notes(): HasMany
    {
        return $this->hasMany(ToothNote::class);
    }
}
