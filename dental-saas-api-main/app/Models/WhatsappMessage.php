<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Concerns\HasUuids;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;
use Illuminate\Support\Carbon;

/**
 * @property string $id
 * @property string $tenant_id
 * @property string|null $appointment_id
 * @property string $type
 * @property string $idempotency_key
 * @property string|null $phone_e164
 * @property string|null $chat_id
 * @property string|null $session_name
 * @property string $body
 * @property Carbon|null $scheduled_at
 * @property Carbon|null $sent_at
 * @property string|null $waha_message_id
 * @property string $status
 * @property string|null $skip_reason
 * @property string|null $error
 * @property int $attempts
 * @property Carbon|null $created_at
 * @property Carbon|null $updated_at
 */
class WhatsappMessage extends Model
{
    use HasUuids;

    public const CONFIRMATION = 'confirmation';

    public const REMINDER = 'reminder';

    public const CANCELLATION = 'cancellation';

    public const REJECTION = 'rejection';

    protected $fillable = [
        'tenant_id',
        'appointment_id',
        'type',
        'idempotency_key',
        'phone_e164',
        'chat_id',
        'session_name',
        'body',
        'scheduled_at',
        'sent_at',
        'waha_message_id',
        'status',
        'skip_reason',
        'error',
        'attempts',
    ];

    protected function casts(): array
    {
        return [
            'scheduled_at' => 'datetime',
            'sent_at' => 'datetime',
            'attempts' => 'integer',
        ];
    }

    /**
     * @return BelongsTo<Tenant, $this>
     */
    public function tenant(): BelongsTo
    {
        return $this->belongsTo(Tenant::class);
    }

    /**
     * @return BelongsTo<Appointment, $this>
     */
    public function appointment(): BelongsTo
    {
        return $this->belongsTo(Appointment::class);
    }
}
