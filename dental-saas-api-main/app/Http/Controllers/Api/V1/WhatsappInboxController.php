<?php

namespace App\Http\Controllers\Api\V1;

use App\Http\Controllers\Controller;
use App\Models\Patient;
use App\Models\WhatsappAccount;
use App\Models\WhatsappConversation;
use App\Models\WhatsappInboxMessage;
use App\Models\WhatsappQuickReply;
use App\Models\WhatsappTag;
use App\Services\Whatsapp\WahaException;
use App\Services\Whatsapp\WhatsappInboxService;
use App\Services\Whatsapp\WhatsappSessionTracker;
use App\Services\Whatsapp\WahaClient;
use App\Support\Tenancy\CurrentTenant;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Validation\ValidationException;

/**
 * The clinic owner's WhatsApp inbox: chat list, thread, replies, labels and tags.
 *
 * Outbound booking confirmations stay on the whatsapp_messages outbox; this is
 * the free-text conversation with the same number.
 */
class WhatsappInboxController extends Controller
{
    public function __construct(
        private readonly WhatsappInboxService $inbox,
        private readonly WahaClient $waha,
        private readonly WhatsappSessionTracker $sessions,
    ) {}

    public function index(Request $request): JsonResponse
    {
        $tenantId = $this->tenantId();
        $query = WhatsappConversation::query()
            ->where('tenant_id', $tenantId)
            ->with(['tags:id,name,color', 'patient:id,full_name'])
            ->where('is_archived', $request->boolean('archived'))
            ->when($request->boolean('unread'), fn ($q) => $q->where('unread_count', '>', 0))
            ->when($request->filled('label'), fn ($q) => $q->where('label', (string) $request->input('label')))
            ->when($request->filled('tag'), fn ($q) => $q->whereHas(
                'tags',
                fn ($tags) => $tags->where('whatsapp_tags.id', (string) $request->input('tag'))
            ))
            ->when($request->filled('search'), function ($q) use ($request): void {
                $search = trim((string) $request->input('search'));
                $digits = preg_replace('/\D+/', '', $search) ?? '';
                $q->where(function ($inner) use ($search, $digits): void {
                    $inner->where('contact_name', 'like', '%'.$search.'%')
                        ->orWhere('last_message_preview', 'like', '%'.$search.'%');
                    if ($digits !== '') {
                        $inner->orWhere('phone_e164', 'like', '%'.$digits.'%');
                    }
                });
            });

        $conversations = $query
            ->orderByDesc('is_pinned')
            ->orderByDesc('last_message_at')
            ->limit(max(1, min((int) $request->input('per_page', 40), 100)))
            ->get();

        return $this->successResponse([
            'conversations' => $conversations->map(fn (WhatsappConversation $conversation): array => $this->conversationPayload($conversation))->all(),
            'labels' => WhatsappConversation::LABELS,
            'unread_total' => WhatsappConversation::query()
                ->where('tenant_id', $tenantId)
                ->where('is_archived', false)
                ->where('unread_count', '>', 0)
                ->count(),
        ]);
    }

    public function meta(): JsonResponse
    {
        $tenantId = $this->tenantId();
        $account = WhatsappAccount::query()->where('tenant_id', $tenantId)->first();
        $subscribed = null;
        if ($account !== null && $this->waha->configured()) {
            $subscribed = $this->waha->hasMessageEvent((string) $account->session_name);
        }

        return $this->successResponse([
            'configured' => $this->waha->configured(),
            'account' => $account === null ? null : [
                'status' => $account->status,
                'phone_masked' => $this->mask($account->phone_e164),
                'session_name' => $account->session_name,
            ],
            // false means incoming messages are not being delivered yet.
            'receives_incoming' => $subscribed,
            'labels' => WhatsappConversation::LABELS,
            'tags' => WhatsappTag::query()
                ->where('tenant_id', $tenantId)
                ->orderBy('name')
                ->get(['id', 'name', 'color'])
                ->all(),
            'quick_replies' => WhatsappQuickReply::query()
                ->where('tenant_id', $tenantId)
                ->orderBy('sort_order')
                ->orderBy('title')
                ->get(['id', 'title', 'body'])
                ->all(),
        ]);
    }

    /**
     * Turns on the WAHA "message" webhook for this clinic's session.
     * WAHA restarts the session; the number stays connected (no QR).
     */
    public function subscribe(): JsonResponse
    {
        if (! $this->waha->configured()) {
            throw ValidationException::withMessages(['whatsapp' => ['WhatsApp is not configured on the server yet.']]);
        }
        $account = $this->account();
        try {
            $session = $this->waha->subscribeMessages((string) $account->session_name);
        } catch (WahaException $exception) {
            $account->last_error = mb_substr($exception->getMessage(), 0, 500);
            $account->save();

            throw ValidationException::withMessages(['session' => [__('errors.whatsapp_unreachable')]]);
        }
        $this->sessions->record($account, $session['status'], $session['phone_e164']);

        return $this->meta();
    }

    public function messages(Request $request, string $conversation): JsonResponse
    {
        $chat = $this->findConversation($conversation);
        $query = WhatsappInboxMessage::query()
            ->where('tenant_id', $chat->tenant_id)
            ->where('conversation_id', $chat->id)
            ->when($request->filled('before'), fn ($q) => $q->where('created_at', '<', (string) $request->input('before')));

        $messages = $query->orderByDesc('created_at')
            ->limit(max(1, min((int) $request->input('per_page', 50), 100)))
            ->get()
            ->reverse()
            ->values();

        return $this->successResponse([
            'conversation' => $this->conversationPayload($chat->load(['tags:id,name,color', 'patient:id,full_name'])),
            'messages' => $messages->map(fn (WhatsappInboxMessage $message): array => [
                'id' => $message->id,
                'direction' => $message->direction,
                'body' => $message->body,
                'kind' => $message->kind,
                'status' => $message->status,
                'sent_at' => $message->sent_at?->toIso8601String(),
                'received_at' => $message->received_at?->toIso8601String(),
                'created_at' => $message->created_at?->toIso8601String(),
            ])->all(),
            'has_more' => $messages->count() === (int) $request->input('per_page', 50),
        ]);
    }

    public function send(Request $request, string $conversation): JsonResponse
    {
        $data = $request->validate([
            'body' => ['required', 'string', 'max:4000'],
        ]);
        $chat = $this->findConversation($conversation);

        try {
            $message = $this->inbox->send($chat, trim($data['body']), (string) $request->user()->id);
        } catch (WahaException $exception) {
            throw ValidationException::withMessages(['body' => [mb_substr($exception->getMessage(), 0, 300)]]);
        }

        return $this->successResponse([
            'message' => [
                'id' => $message->id,
                'direction' => $message->direction,
                'body' => $message->body,
                'kind' => $message->kind,
                'status' => $message->status,
                'sent_at' => $message->sent_at?->toIso8601String(),
                'created_at' => $message->created_at?->toIso8601String(),
            ],
        ], 'Message sent.', 201);
    }

    public function markRead(string $conversation): JsonResponse
    {
        $chat = $this->findConversation($conversation);
        $chat->unread_count = 0;
        $chat->save();

        return $this->successResponse(['unread_count' => 0]);
    }

    public function update(Request $request, string $conversation): JsonResponse
    {
        $data = $request->validate([
            'label' => ['sometimes', 'string', 'in:'.implode(',', WhatsappConversation::LABELS)],
            'is_pinned' => ['sometimes', 'boolean'],
            'is_archived' => ['sometimes', 'boolean'],
            'tags' => ['sometimes', 'array'],
            'tags.*' => ['uuid'],
        ]);

        $chat = $this->findConversation($conversation);
        foreach (['label', 'is_pinned', 'is_archived'] as $field) {
            if (array_key_exists($field, $data)) {
                $chat->{$field} = $data[$field];
            }
        }
        $chat->save();

        if (array_key_exists('tags', $data)) {
            $ids = WhatsappTag::query()
                ->where('tenant_id', $chat->tenant_id)
                ->whereIn('id', $data['tags'])
                ->pluck('id')
                ->all();
            $chat->tags()->sync($ids);
        }

        return $this->successResponse($this->conversationPayload($chat->load(['tags:id,name,color', 'patient:id,full_name'])));
    }

    public function storeTag(Request $request): JsonResponse
    {
        $data = $request->validate([
            'name' => ['required', 'string', 'max:60'],
            'color' => ['sometimes', 'string', 'max:20'],
        ]);
        $tag = WhatsappTag::query()->create([
            'tenant_id' => $this->tenantId(),
            'name' => trim($data['name']),
            'color' => $data['color'] ?? 'gray',
        ]);

        return $this->successResponse(['id' => $tag->id, 'name' => $tag->name, 'color' => $tag->color], 'Tag created.', 201);
    }

    public function destroyTag(string $tag): JsonResponse
    {
        WhatsappTag::query()
            ->where('tenant_id', $this->tenantId())
            ->whereKey($tag)
            ->delete();

        return $this->successResponse(['deleted' => true]);
    }

    public function storeQuickReply(Request $request): JsonResponse
    {
        $data = $request->validate([
            'title' => ['required', 'string', 'max:80'],
            'body' => ['required', 'string', 'max:4000'],
        ]);
        $reply = WhatsappQuickReply::query()->create([
            'tenant_id' => $this->tenantId(),
            'title' => trim($data['title']),
            'body' => trim($data['body']),
            'sort_order' => (int) WhatsappQuickReply::query()->where('tenant_id', $this->tenantId())->max('sort_order') + 1,
        ]);

        return $this->successResponse(['id' => $reply->id, 'title' => $reply->title, 'body' => $reply->body], 'Quick reply created.', 201);
    }

    public function destroyQuickReply(string $quickReply): JsonResponse
    {
        WhatsappQuickReply::query()
            ->where('tenant_id', $this->tenantId())
            ->whereKey($quickReply)
            ->delete();

        return $this->successResponse(['deleted' => true]);
    }

    /**
     * @return array<string, mixed>
     */
    private function conversationPayload(WhatsappConversation $conversation): array
    {
        return [
            'id' => $conversation->id,
            'chat_id' => $conversation->chat_id,
            'phone_masked' => $this->mask($conversation->phone_e164),
            'name' => $conversation->contact_name
                ?? $conversation->patient?->full_name
                ?? $this->mask($conversation->phone_e164)
                ?? '—',
            'patient' => $conversation->patient === null ? null : [
                'id' => $conversation->patient->id,
                'full_name' => $conversation->patient->full_name,
            ],
            'label' => $conversation->label,
            'tags' => $conversation->tags->map(fn (WhatsappTag $tag): array => [
                'id' => $tag->id,
                'name' => $tag->name,
                'color' => $tag->color,
            ])->all(),
            'last_message_preview' => $conversation->last_message_preview,
            'last_message_at' => $conversation->last_message_at?->toIso8601String(),
            'last_message_from_me' => $conversation->last_message_from_me,
            'unread_count' => $conversation->unread_count,
            'is_pinned' => $conversation->is_pinned,
            'is_archived' => $conversation->is_archived,
        ];
    }

    private function findConversation(string $id): WhatsappConversation
    {
        $conversation = WhatsappConversation::query()
            ->where('tenant_id', $this->tenantId())
            ->whereKey($id)
            ->first();

        if ($conversation === null) {
            throw ValidationException::withMessages(['conversation' => ['Conversation not found.']]);
        }

        return $conversation;
    }

    private function account(): WhatsappAccount
    {
        $account = WhatsappAccount::query()->where('tenant_id', $this->tenantId())->first();
        if ($account === null) {
            throw ValidationException::withMessages(['session' => ['Connect WhatsApp before continuing.']]);
        }

        return $account;
    }

    private function tenantId(): string
    {
        return (string) app(CurrentTenant::class)->id();
    }

    private function mask(?string $phone): ?string
    {
        if ($phone === null || $phone === '') {
            return null;
        }
        $digits = preg_replace('/\D+/', '', $phone) ?? '';
        if (strlen($digits) < 6) {
            return '••••';
        }

        return substr($digits, 0, 4).'••••'.substr($digits, -2);
    }
}
