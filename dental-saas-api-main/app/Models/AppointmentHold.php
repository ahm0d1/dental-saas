<?php

namespace App\Models;

use App\Models\Concerns\BelongsToTenant;
use Illuminate\Database\Eloquent\Concerns\HasUuids;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Support\Carbon;

/**
 * A short hold that occupies a doctor slot the same way an appointment does.
 * Staff create, edit, and move treat an active hold as busy.
 *
 * @property string $id
 * @property string $tenant_id
 * @property string $doctor_id
 * @property Carbon $starts_at
 * @property Carbon $ends_at
 * @property string $kind
 * @property string $session_token_hash
 * @property Carbon $expires_at
 * @property Carbon|null $released_at
 */
class AppointmentHold extends Model
{
    use BelongsToTenant, HasUuids;

    protected $fillable = [
        'doctor_id',
        'starts_at',
        'ends_at',
        'kind',
        'session_token_hash',
        'portal_session_hash',
        'expires_at',
        'released_at',
        'appointment_id',
    ];

    protected function casts(): array
    {
        return [
            'starts_at' => 'datetime',
            'ends_at' => 'datetime',
            'expires_at' => 'datetime',
            'released_at' => 'datetime',
        ];
    }
}
