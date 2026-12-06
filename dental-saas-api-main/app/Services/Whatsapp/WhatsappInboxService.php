<?php

namespace App\Services\Whatsapp;

use App\Models\Patient;
use App\Models\WhatsappAccount;
use App\Models\WhatsappConversation;
use App\Models\WhatsappInboxMessage;
use App\Support\Phone\EgyptMobile;
use App\Support\SchemaColumns;
use App\Support\Tenancy\TenantContext;
use Illuminate\Support\Carbon;
use Illuminate\Support\Facades\Log;

/**
 * Keeps the WhatsApp inbox (conversations + chat bubbles) in step with WAHA.
 *
 * Everything here runs either from the WAHA webhook (no tenant context) or from
 * the clinic's own request, so rows are always filtered by tenant_id explicitly.
 */
class WhatsappInboxService
{
    public function __construct(private readonly WahaClient $waha) {}

    /**
     * Stores one incoming WhatsApp message from a WAHA `message` event.
     * Groups, broadcasts and duplicates are ignored.
     */
    public function recordIncoming(string $sessionName, array $payload): void
    {
        $account = WhatsappAccount::query()->where('session_name', $sessionName)->first();
        if ($account === null) {
            return;
        }

        $fromMe = (bool) ($payload['fromMe'] ?? false);
        $chatId = $this->chatIdOf($payload, $fromMe);
        if ($chatId === null) {
            Log::warning('WhatsApp message event without a 1:1 chat skipped', [
                'session' => $sessionName,
                'from' => $payload['from'] ?? null,
                'to' => $payload['to'] ?? null,
            ]);

            return;
        }

        $wahaId = $this->wahaId($payload);
        $existing = $wahaId === null ? null : WhatsappInboxMessage::query()
            ->where('tenant_id', $account->tenant_id)
            ->where('waha_message_id', $wahaId)
            ->first();
        if ($existing !== null) {
            return;
        }

        [$kind, $body] = $this->contentOf($payload);
        $phone = $this->phoneFromChatId($chatId);
        $name = $this->contactName($payload);
        $at = $this->timestamp($payload);

        $conversation = $this->conversation($account, $chatId, $phone, $name);
        WhatsappInboxMessage::query()->create([
            'tenant_id' => $account->tenant_id,
            'conversation_id' => $conversation->id,
            'direction' => $fromMe ? WhatsappInboxMessage::OUT : WhatsappInboxMessage::IN,
            'body' => $body,
            'kind' => $kind,
            'status' => $fromMe ? 'sent' : 'received',
            'waha_message_id' => $wahaId,
            'sent_at' => $fromMe ? $at : null,
            'received_at' => $fromMe ? null : $at,
        ]);

        $conversation->fill([
            'last_message_at' => $at,
            'last_message_preview' => mb_substr($body, 0, 300),
            'last_message_from_me' => $fromMe,
            'unread_count' => $fromMe ? $conversation->unread_count : $conversation->unread_count + 1,
        ]);

        // The chat becomes visible again when the contact writes.
        if (! $fromMe) {
            $conversation->is_archived = false;
        }
        $conversation->save();
    }

    /**
     * Sends a bubble from the clinic's number and records it in the thread.
     */
    public function send(WhatsappConversation $conversation, string $body, ?string $userId): WhatsappInboxMessage
    {
        $account = WhatsappAccount::query()->where('tenant_id', $conversation->tenant_id)->first();
        if ($account === null) {
            throw new WahaException('This clinic has no WhatsApp number yet.', false, false);
        }

        $result = $this->waha->sendText((string) $account->session_name, (string) $conversation->chat_id, $body);

        $message = WhatsappInboxMessage::query()->create([
            'tenant_id' => $conversation->tenant_id,
            'conversation_id' => $conversation->id,
            'direction' => WhatsappInboxMessage::OUT,
            'body' => $body,
            'kind' => 'text',
            'status' => 'sent',
            'waha_message_id' => $result['id'],
            'sent_by_user_id' => $userId,
            'sent_at' => now(),
        ]);

        $conversation->fill([
            'last_message_at' => now(),
            'last_message_preview' => mb_substr($body, 0, 300),
            'last_message_from_me' => true,
        ]);
        // Replying to a chat takes it out of the "new" tray.
        if ($conversation->label === 'new') {
            $conversation->label = 'booking';
        }
        $conversation->save();

        return $message;
    }

    /**
     * Finds the chat, creating it (and linking the patient) the first time.
     */
    public function conversation(
        WhatsappAccount $account,
        string $chatId,
        ?string $phone = null,
        ?string $name = null
    ): WhatsappConversation {
        $query = WhatsappConversation::query()
            ->where('tenant_id', $account->tenant_id)
            ->where('chat_id', $chatId);

        $existing = $query->first();
        if ($existing !== null) {
            if ($name !== null && $name !== '' && $existing->contact_name !== $name) {
                $existing->contact_name = $name;
                $existing->save();
            }

            return $existing;
        }

        $phone ??= $this->phoneFromChatId($chatId);
        $patient = $this->patientFor($account->tenant_id, $phone, $name);

        return WhatsappConversation::query()->create([
            'tenant_id' => $account->tenant_id,
            'chat_id' => $chatId,
            'phone_e164' => $phone,
            'contact_name' => $name ?? $patient?->full_name,
            'patient_id' => $patient?->id,
            'label' => 'new',
            'last_message_at' => now(),
        ]);
    }

    /**
     * The clinic's own patient for this number, so the thread shows a real name.
     */
    public function patientFor(string $tenantId, ?string $phone, ?string $name = null): ?Patient
    {
        if ($phone === null || $phone === '') {
            return null;
        }

        // The webhook runs without a tenant context; Patient is tenant-scoped.
        return TenantContext::run($tenantId, function () use ($tenantId, $phone, $name): ?Patient {
            if (SchemaColumns::has('patients', 'phone_e164')) {
                $patient = Patient::query()
                    ->where('tenant_id', $tenantId)
                    ->where('phone_e164', $phone)
                    ->first();
                if ($patient !== null) {
                    return $patient;
                }
            }

            $national = ltrim(preg_replace('/^\+20/', '0', $phone) ?? '', '0');

            return Patient::query()
                ->where('tenant_id', $tenantId)
                ->where(function ($query) use ($phone, $national, $name): void {
                    $query->where('phone', $phone)
                        ->orWhere('phone', 'like', '%'.$national.'%');
                    if ($name !== null && $name !== '') {
                        $query->orWhere('full_name', $name);
                    }
                })
                ->orderByDesc('created_at')
                ->first();
        });
    }

    /**
     * WAHA reports the message id as a string or as a {_serialized} object.
     *
     * @param  array<string, mixed>  $payload
     */
    private function wahaId(array $payload): ?string
    {
        $id = $payload['id'] ?? null;
        if (is_array($id)) {
            $id = $id['_serialized'] ?? $id['id'] ?? null;
        }

        return WahaClient::shortMessageId(is_string($id) ? $id : null);
    }

    /**
     * @param  array<string, mixed>  $payload
     * @return array{0: string, 1: string} [kind, body]
     */
    private function contentOf(array $payload): array
    {
        $type = strtolower((string) ($payload['type'] ?? 'chat'));
        $body = trim((string) ($payload['body'] ?? ''));
        $kind = match (true) {
            $type === 'chat' || $type === 'text' => 'text',
            str_contains($type, 'image') => 'image',
            str_contains($type, 'video') => 'video',
            str_contains($type, 'audio') || str_contains($type, 'ptt') => 'audio',
            str_contains($type, 'document') => 'document',
            default => 'other',
        };

        if ($body === '') {
            $body = match ($kind) {
                'image' => '[صورة]',
                'video' => '[فيديو]',
                'audio' => '[رسالة صوتية]',
                'document' => '[ملف]',
                default => '[رسالة]',
            };
        }

        return [$kind, $body];
    }

    /**
     * @param  array<string, mixed>  $payload
     */
    private function contactName(array $payload): ?string
    {
        $data = $payload['_data'] ?? [];
        $name = $payload['notifyName'] ?? (is_array($data) ? ($data['notifyName'] ?? null) : null);
        if (! is_string($name)) {
            $name = $payload['name'] ?? null;
        }

        return is_string($name) && trim($name) !== '' ? mb_substr(trim($name), 0, 120) : null;
    }

    /**
     * @param  array<string, mixed>  $payload
     */
    private function timestamp(array $payload): Carbon
    {
        $raw = $payload['timestamp'] ?? null;

        return is_numeric($raw)
            ? Carbon::createFromTimestamp((int) $raw)
            : now();
    }

    private function phoneFromChatId(string $chatId): ?string
    {
        // A @lid id is WhatsApp's opaque linked-device id, not a phone number.
        if (str_ends_with($chatId, '@lid')) {
            return null;
        }

        $digits = preg_replace('/\D+/', '', explode('@', $chatId)[0]);

        return EgyptMobile::tryNormalize(is_string($digits) ? $digits : null);
    }

    /**
     * The 1:1 chat a message belongs to. WhatsApp now reports many contacts only by
     * their @lid, so accepting @c.us alone drops real messages. Groups, channels and
     * status updates are not conversations.
     *
     * @param  array<string, mixed>  $payload
     */
    private function chatIdOf(array $payload, bool $fromMe): ?string
    {
        $raw = $fromMe
            ? ($payload['to'] ?? $payload['chatId'] ?? $payload['from'] ?? null)
            : ($payload['from'] ?? $payload['chatId'] ?? null);

        if (! is_string($raw) || ! str_contains($raw, '@')) {
            return null;
        }

        $domain = strtolower(substr($raw, strpos($raw, '@') + 1));

        return in_array($domain, ['g.us', 'broadcast', 'newsletter', 'status'], true) ? null : $raw;
    }
}
