<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Concerns\HasUuids;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;
use Illuminate\Support\Carbon;

/**
 * One chat bubble in the WhatsApp inbox.
 *
 * @property string $id
 * @property string $tenant_id
 * @property string $conversation_id
 * @property string $direction "in" or "out"
 * @property string $body
 * @property string $kind
 * @property string $status
 * @property string|null $waha_message_id
 * @property string|null $sent_by_user_id
 * @property Carbon|null $sent_at
 * @property Carbon|null $received_at
 * @property Carbon|null $created_at
 * @property Carbon|null $updated_at
 */
class WhatsappInboxMessage extends Model
{
    use HasUuids;

    public const IN = 'in';

    public const OUT = 'out';

    protected $fillable = [
        'tenant_id',
        'conversation_id',
        'direction',
        'body',
        'kind',
        'status',
        'waha_message_id',
        'sent_by_user_id',
        'sent_at',
        'received_at',
    ];

    protected function casts(): array
    {
        return [
            'sent_at' => 'datetime',
            'received_at' => 'datetime',
        ];
    }

    /**
     * @return BelongsTo<WhatsappConversation, $this>
     */
    public function conversation(): BelongsTo
    {
        return $this->belongsTo(WhatsappConversation::class, 'conversation_id');
    }
}
