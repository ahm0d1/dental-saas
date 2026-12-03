<?php

namespace App\Models;

use App\Models\Concerns\BelongsToTenant;
use Illuminate\Database\Eloquent\Concerns\HasUuids;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;
use Illuminate\Support\Carbon;

/**
 * @property string $id
 * @property string $appointment_id
 * @property string $doctor_id
 * @property Carbon $starts_at
 * @property Carbon $ends_at
 * @property string $status
 * @property string|null $hold_id
 * @property Carbon $expires_at
 * @property-read Appointment|null $appointment
 */
class RescheduleRequest extends Model
{
    use BelongsToTenant, HasUuids;

    protected $fillable = [
        'appointment_id',
        'doctor_id',
        'starts_at',
        'ends_at',
        'status',
        'hold_id',
        'expires_at',
        'requested_at',
        'decided_at',
        'decided_by',
    ];

    protected function casts(): array
    {
        return [
            'starts_at' => 'datetime',
            'ends_at' => 'datetime',
            'expires_at' => 'datetime',
            'requested_at' => 'datetime',
            'decided_at' => 'datetime',
        ];
    }

    /**
     * @return BelongsTo<Appointment, $this>
     */
    public function appointment(): BelongsTo
    {
        return $this->belongsTo(Appointment::class);
    }
}
