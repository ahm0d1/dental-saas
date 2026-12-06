<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Concerns\HasUuids;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;
use Illuminate\Database\Eloquent\Relations\BelongsToMany;
use Illuminate\Database\Eloquent\Relations\HasMany;
use Illuminate\Support\Carbon;

/**
 * One WhatsApp chat with a phone number, per clinic.
 *
 * @property string $id
 * @property string $tenant_id
 * @property string $chat_id
 * @property string|null $phone_e164
 * @property string|null $contact_name
 * @property string|null $patient_id
 * @property string $label
 * @property Carbon|null $last_message_at
 * @property string|null $last_message_preview
 * @property bool $last_message_from_me
 * @property int $unread_count
 * @property bool $is_pinned
 * @property bool $is_archived
 * @property Carbon|null $created_at
 * @property Carbon|null $updated_at
 */
class WhatsappConversation extends Model
{
    use HasUuids;

    /** Labels the clinic can put on a chat. */
    public const LABELS = ['new', 'booking', 'follow_up', 'done', 'other'];

    protected $fillable = [
        'tenant_id',
        'chat_id',
        'phone_e164',
        'contact_name',
        'patient_id',
        'label',
        'last_message_at',
        'last_message_preview',
        'last_message_from_me',
        'unread_count',
        'is_pinned',
        'is_archived',
    ];

    protected function casts(): array
    {
        return [
            'last_message_at' => 'datetime',
            'last_message_from_me' => 'boolean',
            'unread_count' => 'integer',
            'is_pinned' => 'boolean',
            'is_archived' => 'boolean',
        ];
    }

    /**
     * @return BelongsTo<Patient, $this>
     */
    public function patient(): BelongsTo
    {
        return $this->belongsTo(Patient::class);
    }

    /**
     * @return HasMany<WhatsappInboxMessage, $this>
     */
    public function messages(): HasMany
    {
        return $this->hasMany(WhatsappInboxMessage::class, 'conversation_id');
    }

    /**
     * @return BelongsToMany<WhatsappTag, $this>
     */
    public function tags(): BelongsToMany
    {
        return $this->belongsToMany(WhatsappTag::class, 'whatsapp_conversation_tag', 'conversation_id', 'tag_id');
    }
}
