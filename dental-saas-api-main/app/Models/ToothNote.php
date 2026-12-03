<?php

namespace App\Models;

use App\Models\Concerns\Auditable;
use App\Models\Concerns\BelongsToTenant;
use Illuminate\Database\Eloquent\Concerns\HasUuids;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;
use Illuminate\Support\Carbon;

/**
 * @property string $id
 * @property string $tenant_id
 * @property string $patient_id
 * @property string $patient_treatment_tooth_id
 * @property string $tooth_number
 * @property string $body
 * @property string|null $created_by
 * @property Carbon|null $created_at
 * @property Carbon|null $updated_at
 * @property-read Patient $patient
 * @property-read PatientTreatmentTooth $patientTreatmentTooth
 * @property-read User|null $createdBy
 */
class ToothNote extends Model
{
    use Auditable, BelongsToTenant, HasUuids;

    protected $fillable = [
        'patient_id',
        'patient_treatment_tooth_id',
        'tooth_number',
        'body',
    ];

    /**
     * @return BelongsTo<Patient, $this>
     */
    public function patient(): BelongsTo
    {
        return $this->belongsTo(Patient::class);
    }

    /**
     * @return BelongsTo<PatientTreatmentTooth, $this>
     */
    public function patientTreatmentTooth(): BelongsTo
    {
        return $this->belongsTo(PatientTreatmentTooth::class);
    }

    /**
     * @return BelongsTo<User, $this>
     */
    public function createdBy(): BelongsTo
    {
        return $this->belongsTo(User::class, 'created_by');
    }
}
