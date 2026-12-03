<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Concerns\HasUuids;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;
use Illuminate\Support\Carbon;

/**
 * @property string $id
 * @property string $tenant_id
 * @property string $session_name
 * @property string|null $phone_e164
 * @property string $status
 * @property bool $enabled
 * @property bool $confirmation_enabled
 * @property bool $reminder_enabled
 * @property int|null $monthly_limit
 * @property Carbon|null $last_status_at
 * @property string|null $last_error
 * @property Carbon|null $created_at
 * @property Carbon|null $updated_at
 */
class WhatsappAccount extends Model
{
    use HasUuids;

    protected $fillable = [
        'tenant_id',
        'session_name',
        'phone_e164',
        'status',
        'enabled',
        'confirmation_enabled',
        'reminder_enabled',
        'monthly_limit',
        'last_status_at',
        'last_error',
    ];

    protected function casts(): array
    {
        return [
            'enabled' => 'boolean',
            'confirmation_enabled' => 'boolean',
            'reminder_enabled' => 'boolean',
            'monthly_limit' => 'integer',
            'last_status_at' => 'datetime',
        ];
    }

    /**
     * @return BelongsTo<Tenant, $this>
     */
    /**
     * The one way a clinic gets a WhatsApp account, whether the owner connects
     * or the platform admin assigns a session: sending on, no monthly limit
     * (the admin sets limits per clinic for now).
     */
    public static function openFor(string $tenantId, string $sessionName): self
    {
        return self::query()->create([
            'tenant_id' => $tenantId,
            'session_name' => $sessionName,
            'status' => 'unknown',
            'enabled' => true,
            'confirmation_enabled' => true,
            'reminder_enabled' => true,
            'monthly_limit' => null,
        ]);
    }

    public function tenant(): BelongsTo
    {
        return $this->belongsTo(Tenant::class);
    }
}
