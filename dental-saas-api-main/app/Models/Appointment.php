<?php

namespace App\Models;

use App\Enums\AppointmentStatus;
use App\Enums\AppointmentType;
use App\Models\Concerns\Auditable;
use App\Models\Concerns\BelongsToTenant;
use App\Support\SchemaColumns;
use Illuminate\Database\Eloquent\Concerns\HasUuids;
use Illuminate\Database\Eloquent\Factories\HasFactory;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;
use Illuminate\Database\Eloquent\Relations\HasMany;
use Illuminate\Support\Carbon;

/**
 * @property string $id
 * @property string $tenant_id
 * @property string $patient_id
 * @property string|null $treatment_plan_id
 * @property string|null $doctor_id
 * @property string|null $booked_doctor_id
 * @property string|null $created_by
 * @property Carbon $scheduled_at
 * @property Carbon|null $checked_in_at
 * @property Carbon|null $started_at
 * @property Carbon|null $completed_at
 * @property int $duration_minutes
 * @property string|null $service_id
 * @property string|null $fee
 * @property AppointmentStatus $status
 * @property AppointmentType $appointment_type
 * @property string|null $notes
 * @property string $source
 * @property string|null $visit_type_key
 * @property Carbon|null $end_at
 * @property Carbon|null $pending_expires_at
 * @property Carbon|null $confirmed_at
 * @property string|null $confirmed_by
 * @property Carbon|null $cancelled_at
 * @property string|null $cancelled_by_type
 * @property string|null $cancel_reason
 * @property string|null $submitted_name
 * @property string|null $submitted_phone_e164
 * @property string|null $submitted_address
 * @property Carbon|null $submitted_date_of_birth
 * @property string|null $submission_hash
 * @property string|null $portal_locale
 * @property int $reschedule_count
 * @property Carbon|null $created_at
 * @property Carbon|null $updated_at
 * @property-read Patient|null $patient
 * @property-read TreatmentPlan|null $treatmentPlan
 * @property-read User|null $doctor
 * @property-read User|null $creator
 * @property-read Tenant|null $tenant
 */
class Appointment extends Model
{
    use Auditable, BelongsToTenant, HasFactory,HasUuids;

    protected static function booted(): void
    {
        static::saving(function (Appointment $appointment): void {
            // Before the first insert these attributes may still be unset.
            if (SchemaColumns::has('appointments', 'end_at')
                && $appointment->getAttribute('scheduled_at') !== null
                && $appointment->getAttribute('duration_minutes') !== null
            ) {
                $appointment->end_at = $appointment->scheduled_at
                    ->copy()
                    ->utc()
                    ->addMinutes((int) $appointment->duration_minutes);
            }

            if (! $appointment->isDirty('status')) {
                return;
            }

            $now = now();

            if ($appointment->status === AppointmentStatus::CHECKED_IN && $appointment->checked_in_at === null) {
                $appointment->checked_in_at = $now;
            }

            if ($appointment->status === AppointmentStatus::IN_PROGRESS) {
                if ($appointment->started_at === null) {
                    $appointment->started_at = $now;
                }
                if ($appointment->checked_in_at === null) {
                    $appointment->checked_in_at = $now;
                }
            }
        });
    }

    protected $fillable = [
        'patient_id',
        'treatment_plan_id',
        'doctor_id',
        'booked_doctor_id',
        'created_by',
        'scheduled_at',
        'duration_minutes',
        'status',
        'appointment_type',
        'service_id',
        'fee',
        'notes',
        'source',
        'visit_type_key',
        'submitted_name',
        'submitted_phone_e164',
        'submitted_address',
        'submitted_date_of_birth',
        'portal_locale',
        'submission_hash',
        'pending_expires_at',
        'confirmed_at',
        'confirmed_by',
        'cancelled_at',
        'cancelled_by_type',
        'cancel_reason',
        'reschedule_count',
        'checked_in_at',
        'started_at',
        'completed_at',
    ];

    protected function casts(): array
    {
        return [
            'scheduled_at' => 'datetime',
            'end_at' => 'datetime',
            'pending_expires_at' => 'datetime',
            'submitted_date_of_birth' => 'date',
            'confirmed_at' => 'datetime',
            'cancelled_at' => 'datetime',
            'checked_in_at' => 'datetime',
            'started_at' => 'datetime',
            'completed_at' => 'datetime',
            'duration_minutes' => 'integer',
            'fee' => 'decimal:2',
            'status' => AppointmentStatus::class,
            'appointment_type' => AppointmentType::class,
            'created_at' => 'datetime',
            'updated_at' => 'datetime',
        ];
    }

    // Relationships

    /**
     * @return BelongsTo<Patient, $this>
     */
    public function patient(): BelongsTo
    {
        return $this->belongsTo(Patient::class)->withoutGlobalScope(Patient::PLACEHOLDER_SCOPE);
    }

    /**
     * @return HasMany<WhatsappMessage, $this>
     */
    public function whatsappMessages(): HasMany
    {
        return $this->hasMany(WhatsappMessage::class);
    }

    /**
     * @return BelongsTo<TreatmentPlan, $this>
     */
    public function treatmentPlan(): BelongsTo
    {
        return $this->belongsTo(TreatmentPlan::class);
    }

    public function service(): BelongsTo
    {
        return $this->belongsTo(TreatmentTemplate::class, 'service_id');
    }

    /**
     * @return BelongsTo<User, $this>
     */
    public function doctor(): BelongsTo
    {
        return $this->belongsTo(User::class, 'doctor_id');
    }

    public function creator(): BelongsTo
    {
        return $this->belongsTo(User::class, 'created_by');
    }

    public function treatmentSessions(): HasMany
    {
        return $this->hasMany(TreatmentSession::class);
    }

    public function toothRecords(): HasMany
    {
        return $this->hasMany(ToothRecord::class);
    }

    public function invoices(): HasMany
    {
        return $this->hasMany(Invoice::class);
    }

    public function xrayAttachments(): HasMany
    {
        return $this->hasMany(XrayAttachment::class);
    }
}
