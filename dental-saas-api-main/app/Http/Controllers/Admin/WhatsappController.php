<?php

namespace App\Http\Controllers\Admin;

use App\Http\Controllers\Controller;
use App\Models\Tenant;
use App\Models\WhatsappAccount;
use App\Models\WhatsappMessage;
use App\Services\Whatsapp\WahaClient;
use App\Services\Whatsapp\WahaException;
use App\Services\Whatsapp\WhatsappBookingNotifier;
use App\Services\Whatsapp\WhatsappSessionTracker;
use App\Services\Whatsapp\WhatsappTemplates;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Carbon;
use Illuminate\Validation\Rule;
use Illuminate\Validation\Rules\Unique;
use Illuminate\Validation\ValidationException;

class WhatsappController extends Controller
{
    /** Message type => count key in the stats. */
    private const TYPE_KEYS = [
        WhatsappMessage::CONFIRMATION => 'confirmations',
        WhatsappMessage::REMINDER => 'reminders',
        WhatsappMessage::CANCELLATION => 'cancellations',
        WhatsappMessage::REJECTION => 'rejections',
    ];

    public function __construct(
        private readonly WhatsappBookingNotifier $notifier,
        private readonly WahaClient $waha,
        private readonly WhatsappSessionTracker $sessions,
    ) {}

    public function overview(Request $request): JsonResponse
    {
        [$from, $to] = $this->range($request);
        $counts = $this->counts($from, $to);

        return $this->successResponse([
            'server_enabled' => (bool) config('services.whatsapp.enabled'),
            'configured' => $this->waha->configured(),
            // Lets the admin check WAHA posts to the public URL, not localhost.
            'webhook_url' => $this->waha->webhookUrl(),
            'settings' => $this->settingsPayload(),
            'range' => ['from' => $from->toDateString(), 'to' => $to->toDateString()],
            'totals' => [
                'messages' => $counts['messages'],
                'confirmations' => $counts['confirmations'],
                'reminders' => $counts['reminders'],
                'cancellations' => $counts['cancellations'],
                'rejections' => $counts['rejections'],
                'sent' => $counts['sent'],
                'delivered' => $counts['delivered'],
                'read' => $counts['read'],
                'failed' => $counts['failed'],
            ],
            'sessions' => [
                'connected' => WhatsappAccount::query()->where('status', 'working')->count(),
                'disconnected' => WhatsappAccount::query()->where('status', '!=', 'working')->count(),
                'disabled' => WhatsappAccount::query()->where('enabled', false)->count(),
            ],
        ]);
    }

    public function clinics(Request $request): JsonResponse
    {
        [$from, $to] = $this->range($request);
        $query = Tenant::query()->orderBy('name');
        if ($request->filled('clinic_id')) {
            $query->whereKey($request->string('clinic_id'));
        }
        if ($request->filled('connection')) {
            $status = (string) $request->string('connection');
            $status === 'not_assigned'
                ? $query->whereNotIn('id', WhatsappAccount::query()->select('tenant_id'))
                : $query->whereIn('id', WhatsappAccount::query()->where('status', $status)->select('tenant_id'));
        }
        // Message filters run in the query so pages and totals stay correct.
        $type = (string) $request->string('type');
        $messageStatus = (string) $request->string('message_status');
        if (array_key_exists($type, self::TYPE_KEYS) || $messageStatus !== '') {
            $query->whereIn('id', WhatsappMessage::query()
                ->where('created_at', '>=', $from)
                ->where('created_at', '<', $to)
                ->when(array_key_exists($type, self::TYPE_KEYS), fn ($messages) => $messages->where('type', $type))
                ->when($messageStatus !== '', fn ($messages) => $messages->where('status', $messageStatus))
                ->select('tenant_id'));
        }

        $page = $query->paginate(25);
        $ids = collect($page->items())->pluck('id');
        $accounts = WhatsappAccount::query()->whereIn('tenant_id', $ids)->get()->keyBy('tenant_id');
        $stats = $this->statsFor($ids->all(), $from, $to);

        $items = collect($page->items())->map(function (Tenant $tenant) use ($accounts, $stats): array {
            return $this->clinicRow($tenant, $accounts->get($tenant->id), $stats[$tenant->id] ?? []);
        })->values();

        return $this->successResponse([
            'items' => $items,
            'meta' => [
                'current_page' => $page->currentPage(),
                'last_page' => $page->lastPage(),
                'per_page' => $page->perPage(),
                'total' => $page->total(),
            ],
        ]);
    }

    public function show(Tenant $tenant): JsonResponse
    {
        $account = WhatsappAccount::query()->where('tenant_id', $tenant->id)->first();
        $from = now()->startOfMonth();

        return $this->successResponse([
            'clinic' => $this->clinicRow($tenant, $account, $this->statsFor([$tenant->id], $from, now())[$tenant->id] ?? []),
            'settings' => $this->settingsPayload(),
        ]);
    }

    public function updateSettings(Request $request): JsonResponse
    {
        $data = $request->validate([
            'enabled' => ['sometimes', 'boolean'],
            'confirmation_enabled' => ['sometimes', 'boolean'],
            'reminder_enabled' => ['sometimes', 'boolean'],
            'confirmation_template' => ['sometimes', 'string', 'max:2000'],
            'reminder_template' => ['sometimes', 'string', 'max:2000'],
        ]);

        $settings = $this->notifier->settings();
        try {
            if (array_key_exists('confirmation_template', $data)) {
                $data['confirmation_template'] = WhatsappTemplates::assertValid($data['confirmation_template']);
            }
            if (array_key_exists('reminder_template', $data)) {
                $data['reminder_template'] = WhatsappTemplates::assertValid($data['reminder_template']);
            }
        } catch (\InvalidArgumentException $exception) {
            throw ValidationException::withMessages(['template' => [$exception->getMessage()]]);
        }
        $settings->fill($data)->save();

        return $this->successResponse($this->settingsPayload());
    }

    public function updateClinic(Request $request, Tenant $tenant): JsonResponse
    {
        $data = $request->validate([
            'enabled' => ['sometimes', 'boolean'],
            'confirmation_enabled' => ['sometimes', 'boolean'],
            'reminder_enabled' => ['sometimes', 'boolean'],
            'monthly_limit' => ['sometimes', 'nullable', 'integer', 'min:1', 'max:1000000'],
            'session_name' => ['sometimes', 'string', 'regex:/^[A-Za-z0-9][A-Za-z0-9_-]{0,53}$/', $this->uniqueSession($tenant)],
        ]);

        $account = $this->accountFor($tenant, $data['session_name'] ?? null);
        unset($data['session_name']);
        if ($data !== []) {
            $account->fill($data)->save();
        }

        return $this->successResponse($this->accountPayload($account));
    }

    public function createSession(Request $request, Tenant $tenant): JsonResponse
    {
        $data = $request->validate([
            'session_name' => ['required', 'string', 'regex:/^[A-Za-z0-9][A-Za-z0-9_-]{0,53}$/', $this->uniqueSession($tenant)],
        ]);
        $account = $this->accountFor($tenant, $data['session_name']);

        try {
            $session = $this->waha->ensureSession($data['session_name']);
            $account->last_error = null;
            $this->sessions->record($account, $session['status'], $session['phone_e164']);
        } catch (WahaException $exception) {
            $account->last_error = mb_substr($exception->getMessage(), 0, 500);
            $account->save();
            throw ValidationException::withMessages(['session_name' => [$account->last_error]]);
        }

        return $this->successResponse($this->accountPayload($account));
    }

    public function refresh(Tenant $tenant): JsonResponse
    {
        $account = WhatsappAccount::query()->where('tenant_id', $tenant->id)->firstOrFail();
        try {
            $session = $this->waha->findSession($account->session_name)
                ?? ['status' => 'stopped', 'phone_e164' => null];
            $this->sessions->record($account, $session['status'], $session['phone_e164']);
        } catch (WahaException $exception) {
            $account->last_error = mb_substr($exception->getMessage(), 0, 500);
            $account->save();
        }

        return $this->successResponse($this->accountPayload($account));
    }

    public function qr(Tenant $tenant): JsonResponse
    {
        $account = WhatsappAccount::query()->where('tenant_id', $tenant->id)->firstOrFail();
        try {
            $image = $this->waha->qrImage($account->session_name);
        } catch (WahaException $exception) {
            throw ValidationException::withMessages(['qr' => [mb_substr($exception->getMessage(), 0, 500)]]);
        }

        return $this->successResponse(['image' => $image]);
    }

    public function logout(Request $request, Tenant $tenant): JsonResponse
    {
        $request->validate(['confirm' => ['required', 'accepted']]);
        $account = WhatsappAccount::query()->where('tenant_id', $tenant->id)->firstOrFail();
        // Saved before calling WAHA so its status webhook is not read as an unexpected drop.
        $previous = $account->status;
        $account->status = 'stopped';
        $account->save();
        try {
            $this->waha->logout($account->session_name);
        } catch (WahaException $exception) {
            $account->status = $previous;
            $account->last_error = mb_substr($exception->getMessage(), 0, 500);
            $account->save();
            throw ValidationException::withMessages(['session' => [$account->last_error]]);
        }
        $account->phone_e164 = null;
        $account->last_error = null;
        $account->last_status_at = now();
        $account->save();

        return $this->successResponse($this->accountPayload($account));
    }

    public function messages(Request $request, Tenant $tenant): JsonResponse
    {
        $query = WhatsappMessage::query()->where('tenant_id', $tenant->id)->latest();
        if ($request->filled('type')) {
            $query->where('type', $request->string('type'));
        }
        if ($request->filled('status')) {
            $query->where('status', $request->string('status'));
        }
        $page = $query->paginate(25);

        return $this->successResponse([
            // No message text: it holds patient names and visit times, which the
            // platform admin does not need to support a clinic.
            'items' => collect($page->items())->map(fn (WhatsappMessage $message): array => [
                'id' => $message->id,
                'appointment_id' => $message->appointment_id,
                'type' => $message->type,
                'status' => $message->status,
                'phone_masked' => $this->mask($message->phone_e164),
                'scheduled_at' => $message->scheduled_at?->toIso8601String(),
                'sent_at' => $message->sent_at?->toIso8601String(),
                'skip_reason' => $message->skip_reason,
                'error' => $message->error,
                'attempts' => $message->attempts,
            ])->all(),
            'meta' => [
                'current_page' => $page->currentPage(),
                'last_page' => $page->lastPage(),
                'per_page' => $page->perPage(),
                'total' => $page->total(),
            ],
        ]);
    }

    private function uniqueSession(Tenant $tenant): Unique
    {
        return Rule::unique('whatsapp_accounts', 'session_name')->ignore($tenant->id, 'tenant_id');
    }

    private function accountFor(Tenant $tenant, ?string $sessionName): WhatsappAccount
    {
        $account = WhatsappAccount::query()->where('tenant_id', $tenant->id)->first();
        if ($account === null) {
            if ($sessionName === null) {
                throw ValidationException::withMessages(['session_name' => ['Assign a WAHA session first.']]);
            }

            return WhatsappAccount::openFor((string) $tenant->id, $sessionName);
        }
        if ($sessionName !== null && $sessionName !== $account->session_name) {
            $account->session_name = $sessionName;
            $account->status = 'unknown';
            $account->phone_e164 = null;
            $account->save();
        }

        return $account;
    }

    /**
     * @param  list<string>  $tenantIds
     * @return array<string, array{messages: int, confirmations: int, reminders: int, cancellations: int, rejections: int, failed: int, last_message_at: Carbon|null, status_counts: array<string, int>}>
     */
    private function statsFor(array $tenantIds, Carbon $from, Carbon $to): array
    {
        if ($tenantIds === []) {
            return [];
        }
        $query = WhatsappMessage::query()
            ->whereIn('tenant_id', $tenantIds)
            ->where('created_at', '>=', $from)
            ->where('created_at', '<', $to);
        $rows = $query->get(['tenant_id', 'type', 'status', 'sent_at']);
        $stats = [];
        foreach ($rows as $row) {
            $bucket = $stats[$row->tenant_id] ?? [
                'messages' => 0, 'confirmations' => 0, 'reminders' => 0, 'cancellations' => 0, 'rejections' => 0,
                'failed' => 0, 'last_message_at' => null, 'status_counts' => [],
            ];
            $bucket['messages']++;
            if (isset(self::TYPE_KEYS[$row->type])) {
                $bucket[self::TYPE_KEYS[$row->type]]++;
            }
            if ($row->status === 'failed') {
                $bucket['failed']++;
            }
            $bucket['status_counts'][$row->status] = ($bucket['status_counts'][$row->status] ?? 0) + 1;
            if ($row->sent_at !== null && ($bucket['last_message_at'] === null || $row->sent_at->gt($bucket['last_message_at']))) {
                $bucket['last_message_at'] = $row->sent_at;
            }
            $stats[$row->tenant_id] = $bucket;
        }

        return $stats;
    }

    /**
     * @param  array<string, mixed>  $stats
     * @return array<string, mixed>
     */
    private function clinicRow(Tenant $tenant, ?WhatsappAccount $account, array $stats): array
    {
        return [
            'tenant_id' => $tenant->id,
            'clinic_name' => $tenant->name,
            'phone_masked' => $this->mask($account?->phone_e164),
            'session_name' => $account?->session_name,
            'connection_status' => $account->status ?? 'not_assigned',
            'enabled' => (bool) ($account?->enabled),
            'confirmation_enabled' => (bool) ($account->confirmation_enabled ?? true),
            'reminder_enabled' => (bool) ($account->reminder_enabled ?? true),
            'monthly_limit' => $account?->monthly_limit,
            'messages' => (int) ($stats['messages'] ?? 0),
            'confirmations' => (int) ($stats['confirmations'] ?? 0),
            'reminders' => (int) ($stats['reminders'] ?? 0),
            'cancellations' => (int) ($stats['cancellations'] ?? 0),
            'rejections' => (int) ($stats['rejections'] ?? 0),
            'failed' => (int) ($stats['failed'] ?? 0),
            'status_counts' => $stats['status_counts'] ?? [],
            'last_message_at' => isset($stats['last_message_at']) && $stats['last_message_at'] instanceof Carbon
                ? $stats['last_message_at']->toIso8601String()
                : null,
            'last_error' => $account?->last_error,
            'sending_blocked_by' => $this->notifier->sendingBlockedBy((string) $tenant->id),
        ];
    }

    /**
     * @return array<string, int>
     */
    private function counts(Carbon $from, Carbon $to): array
    {
        $rows = WhatsappMessage::query()->where('created_at', '>=', $from)->where('created_at', '<', $to)->get(['type', 'status']);
        $sent = $rows->whereIn('status', ['sent', 'delivered', 'read'])->count();

        return [
            'messages' => $rows->count(),
            'confirmations' => $rows->where('type', 'confirmation')->count(),
            'reminders' => $rows->where('type', 'reminder')->count(),
            'cancellations' => $rows->where('type', 'cancellation')->count(),
            'rejections' => $rows->where('type', 'rejection')->count(),
            'sent' => $sent,
            'delivered' => $rows->whereIn('status', ['delivered', 'read'])->count(),
            'read' => $rows->where('status', 'read')->count(),
            'failed' => $rows->where('status', 'failed')->count(),
        ];
    }

    /**
     * Inclusive day range from the query (`from`, `to` as dates); `to` is returned as the next midnight.
     *
     * @return array{0: Carbon, 1: Carbon}
     */
    private function range(Request $request): array
    {
        $request->validate([
            'from' => ['nullable', 'date'],
            'to' => ['nullable', 'date'],
        ]);

        $from = $request->filled('from') ? Carbon::parse((string) $request->string('from'))->startOfDay() : now()->startOfMonth();
        $to = $request->filled('to') ? Carbon::parse((string) $request->string('to'))->addDay()->startOfDay() : now()->addDay()->startOfDay();

        return [$from, $to];
    }

    /**
     * @return array<string, mixed>
     */
    private function settingsPayload(): array
    {
        $settings = $this->notifier->settings();

        return [
            'enabled' => $settings->enabled,
            'confirmation_enabled' => $settings->confirmation_enabled,
            'reminder_enabled' => $settings->reminder_enabled,
            'confirmation_template' => $settings->confirmation_template,
            'reminder_template' => $settings->reminder_template,
        ];
    }

    /**
     * @return array<string, mixed>
     */
    private function accountPayload(WhatsappAccount $account): array
    {
        return [
            'tenant_id' => $account->tenant_id,
            'session_name' => $account->session_name,
            'phone_masked' => $this->mask($account->phone_e164),
            'connection_status' => $account->status,
            'enabled' => $account->enabled,
            'confirmation_enabled' => $account->confirmation_enabled,
            'reminder_enabled' => $account->reminder_enabled,
            'monthly_limit' => $account->monthly_limit,
            'last_error' => $account->last_error,
        ];
    }

    private function mask(?string $phone): ?string
    {
        if ($phone === null || $phone === '') {
            return null;
        }
        if (strlen($phone) < 6) {
            return '•••';
        }

        return substr($phone, 0, 4).str_repeat('•', strlen($phone) - 6).substr($phone, -2);
    }
}
