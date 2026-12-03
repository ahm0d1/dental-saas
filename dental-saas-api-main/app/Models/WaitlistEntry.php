<?php

namespace App\Models;

use App\Enums\WaitlistStatus;
use App\Models\Concerns\Auditable;
use App\Models\Concerns\BelongsToTenant;
use Illuminate\Database\Eloquent\Builder;
use Illuminate\Database\Eloquent\Concerns\HasUuids;
use Illuminate\Database\Eloquent\Factories\HasFactory;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;
use Illuminate\Support\Carbon;

/**
 * @property string $id
 * @property string $tenant_id
 * @property string $patient_id
 * @property string|null $preferred_doctor_id
 * @property string|null $treatment_template_id
 * @property Carbon $date_from
 * @property Carbon|null $date_to
 * @property string|null $time_from
 * @property string|null $time_to
 * @property int $duration_minutes
 * @property WaitlistStatus $status
 * @property string|null $appointment_id
 * @property string|null $notes
 * @property string|null $created_by
 * @property Carbon|null $created_at
 * @property Carbon|null $updated_at
 * @property-read Patient $patient
 * @property-read User|null $preferredDoctor
 * @property-read TreatmentTemplate|null $treatmentTemplate
 * @property-read Appointment|null $appointment
 * @property-read User|null $creator
 */
class WaitlistEntry extends Model
{
    use Auditable, BelongsToTenant, HasFactory, HasUuids;

    protected $fillable = [
        'patient_id',
        'preferred_doctor_id',
        'treatment_template_id',
        'date_from',
        'date_to',
        'time_from',
        'time_to',
        'duration_minutes',
        'status',
        'appointment_id',
        'notes',
        'created_by',
    ];

    protected function casts(): array
    {
        return [
            'date_from' => 'date',
            'date_to' => 'date',
            'duration_minutes' => 'integer',
            'status' => WaitlistStatus::class,
        ];
    }

    /**
     * Today's date in the clinic timezone (Y-m-d).
     */
    public static function clinicToday(): string
    {
        return Carbon::now((string) config('clinic.timezone', 'Africa/Cairo'))->toDateString();
    }

    /**
     * A waiting entry whose date range has ended. It stays waiting so
     * reception can move its dates, but it is hidden from the normal list
     * and cannot be booked as it is.
     */
    public function isExpired(): bool
    {
        return $this->date_to !== null && $this->date_to->toDateString() < self::clinicToday();
    }

    /**
     * @param  Builder<WaitlistEntry>  $query
     * @return Builder<WaitlistEntry>
     */
    public function scopeExpired(Builder $query): Builder
    {
        return $query->whereNotNull('date_to')->where('date_to', '<', self::clinicToday());
    }

    /**
     * @param  Builder<WaitlistEntry>  $query
     * @return Builder<WaitlistEntry>
     */
    public function scopeNotExpired(Builder $query): Builder
    {
        return $query->where(function (Builder $query): void {
            $query->whereNull('date_to')->orWhere('date_to', '>=', self::clinicToday());
        });
    }

    public function getTimeFromAttribute(?string $value): ?string
    {
        return self::clock($value);
    }

    public function getTimeToAttribute(?string $value): ?string
    {
        return self::clock($value);
    }

    private static function clock(?string $value): ?string
    {
        if ($value === null || $value === '') {
            return null;
        }

        return substr($value, 0, 5);
    }

    /**
     * @return BelongsTo<Patient, $this>
     */
    public function patient(): BelongsTo
    {
        return $this->belongsTo(Patient::class);
    }

    /**
     * @return BelongsTo<User, $this>
     */
    public function preferredDoctor(): BelongsTo
    {
        return $this->belongsTo(User::class, 'preferred_doctor_id');
    }

    /**
     * @return BelongsTo<TreatmentTemplate, $this>
     */
    public function treatmentTemplate(): BelongsTo
    {
        return $this->belongsTo(TreatmentTemplate::class);
    }

    /**
     * @return BelongsTo<Appointment, $this>
     */
    public function appointment(): BelongsTo
    {
        return $this->belongsTo(Appointment::class);
    }

    /**
     * @return BelongsTo<User, $this>
     */
    public function creator(): BelongsTo
    {
        return $this->belongsTo(User::class, 'created_by');
    }
}
