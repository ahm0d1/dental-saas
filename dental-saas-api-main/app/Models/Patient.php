<?php

namespace App\Models;

use App\Import\Patients\AgeCalculator;
use App\Models\Concerns\Auditable;
use App\Models\Concerns\BelongsToTenant;
use App\Support\Phone\EgyptMobile;
use App\Support\SchemaColumns;
use Carbon\Carbon;
use Illuminate\Database\Eloquent\Builder;
use Illuminate\Database\Eloquent\Collection;
use Illuminate\Database\Eloquent\Concerns\HasUuids;
use Illuminate\Database\Eloquent\Factories\HasFactory;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\HasMany;

/**
 * @property string $id
 * @property string $tenant_id
 * @property string $full_name
 * @property string|null $phone
 * @property Carbon|null $date_of_birth
 * @property string|null $gender
 * @property string|null $address
 * @property int|null $age_years
 * @property array<string, mixed>|null $medical_history
 * @property string|null $notes
 * @property Carbon|null $created_at
 * @property Carbon|null $updated_at
 * @property-read Collection<int, Appointment> $appointments
 * @property-read Collection<int, ToothRecord> $toothRecords
 * @property-read Collection<int, ToothNote> $toothNotes
 * @property-read Collection<int, Invoice> $invoices
 * @property-read Collection<int, XrayAttachment> $xrayAttachments
 * @property-read Collection<int, LabWork> $labWorks
 * @property-read Collection<int, Prescription> $prescriptions
 */
class Patient extends Model
{
    /**
     * Hides the one unverified portal patient per clinic from every Eloquent
     * patient query, including the appointment patient() relation.
     * Load that row with withoutGlobalScope(self::PLACEHOLDER_SCOPE).
     * There is no DB::table('patients') read in the app. A future raw query
     * must add is_portal_placeholder = false itself.
     */
    public const PLACEHOLDER_SCOPE = 'excludePortalPlaceholders';

    use Auditable, BelongsToTenant, HasFactory, HasUuids;

    protected $fillable = [
        'full_name',
        'phone',
        'date_of_birth',
        'gender',
        'address',
        'medical_history',
        'notes',
    ];

    protected function casts(): array
    {
        return [
            'date_of_birth' => 'date',
            'age_years' => 'integer',
            'medical_history' => 'array',
            'is_portal_placeholder' => 'boolean',
            'whatsapp_opt_in' => 'boolean',
            'whatsapp_opt_in_at' => 'datetime',
        ];
    }

    /**
     * Messages go to every patient unless staff recorded that they asked to stop.
     * whatsapp_opt_in: null = not asked, true = agreed (online booking), false = stop.
     */
    /**
     * Completed years from the date of birth when we have one.
     * age_years is the age an import recorded when the file had no date of birth. Only the
     * import writes it, at created_at, so it grows by one on each anniversary of that day.
     */
    public function resolvedAge(?string $today = null): ?int
    {
        $timezone = (string) config('clinic.timezone', 'Africa/Cairo');
        $today ??= Carbon::now($timezone)->toDateString();

        if ($this->date_of_birth !== null) {
            return AgeCalculator::completedYears($this->date_of_birth->format('Y-m-d'), $today);
        }

        if ($this->age_years === null || $this->created_at === null) {
            return $this->age_years;
        }

        $recordedOn = $this->created_at->copy()->setTimezone($timezone)->toDateString();

        return $this->age_years + max(0, AgeCalculator::completedYears($recordedOn, $today));
    }

    public function receivesWhatsapp(): bool
    {
        return $this->whatsapp_opt_in !== false;
    }

    /**
     * Staff record that the patient asked to stop WhatsApp messages, or allow them again.
     */
    public function setWhatsappOptOut(bool $optOut, ?string $byUserId): void
    {
        if ($optOut === ! $this->receivesWhatsapp()) {
            return;
        }

        $this->forceFill([
            'whatsapp_opt_in' => $optOut ? false : null,
            'whatsapp_opt_in_at' => now(),
            'whatsapp_opt_in_source' => 'staff',
            'whatsapp_opt_in_by_user_id' => $byUserId,
        ])->save();
    }

    protected static function booted(): void
    {
        static::addGlobalScope(self::PLACEHOLDER_SCOPE, function (Builder $builder): void {
            if (! SchemaColumns::has('patients', 'is_portal_placeholder')) {
                return;
            }

            $builder->where($builder->getModel()->getTable().'.is_portal_placeholder', false);
        });

        static::saving(function (Patient $patient): void {
            if (! SchemaColumns::has('patients', 'phone_e164') || ! $patient->isDirty('phone')) {
                return;
            }

            $patient->phone_e164 = EgyptMobile::tryNormalize($patient->phone);
        });
    }

    // Relationships
    public function appointments(): HasMany
    {
        return $this->hasMany(Appointment::class);
    }

    public function toothRecords(): HasMany
    {
        return $this->hasMany(ToothRecord::class);
    }

    /**
     * @return HasMany<ToothNote, $this>
     */
    public function toothNotes(): HasMany
    {
        return $this->hasMany(ToothNote::class);
    }

    /**
     * @return HasMany<Invoice, $this>
     */
    public function invoices(): HasMany
    {
        return $this->hasMany(Invoice::class);
    }

    /**
     * @return HasMany<XrayAttachment, $this>
     */
    public function xrayAttachments(): HasMany
    {
        return $this->hasMany(XrayAttachment::class);
    }

    public function treatments(): HasMany
    {
        return $this->hasMany(PatientTreatment::class);
    }

    public function treatmentPlans(): HasMany
    {
        return $this->hasMany(TreatmentPlan::class);
    }

    /**
     * @return HasMany<LabWork, $this>
     */
    public function labWorks(): HasMany
    {
        return $this->hasMany(LabWork::class);
    }

    /**
     * @return HasMany<Prescription, $this>
     */
    public function prescriptions(): HasMany
    {
        return $this->hasMany(Prescription::class);
    }
}
