<?php

namespace App\Http\Controllers\Api\V1;

use App\Http\Controllers\Controller;
use App\Models\WhatsappAccount;
use App\Models\WhatsappMessage;
use App\Services\Whatsapp\WahaClient;
use App\Services\Whatsapp\WahaException;
use App\Services\Whatsapp\WhatsappBookingNotifier;
use App\Services\Whatsapp\WhatsappSessionTracker;
use App\Support\Tenancy\CurrentTenant;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Validation\ValidationException;

class ClinicWhatsappController extends Controller
{
    public function __construct(
        private readonly WahaClient $waha,
        private readonly WhatsappSessionTracker $sessions,
        private readonly WhatsappBookingNotifier $notifier,
    ) {}

    public function show(): JsonResponse
    {
        return $this->successResponse($this->payload());
    }

    public function connect(): JsonResponse
    {
        $this->ensureConfigured();
        $tenantId = $this->tenantId();
        $account = WhatsappAccount::query()->where('tenant_id', $tenantId)->first();
        if ($account === null) {
            $account = WhatsappAccount::openFor($tenantId, $this->sessionName($tenantId));
        }

        try {
            $session = $this->waha->ensureSession($account->session_name);
            $account->last_error = null;
            $this->sessions->record($account, $session['status'], $session['phone_e164']);
        } catch (WahaException $exception) {
            $this->unreachable($account, $exception);
        }

        return $this->successResponse($this->payload());
    }

    public function refresh(): JsonResponse
    {
        $this->ensureConfigured();
        $account = $this->account();
        try {
            $session = $this->waha->findSession($account->session_name)
                ?? ['status' => 'stopped', 'phone_e164' => null];
            $this->sessions->record($account, $session['status'], $session['phone_e164']);
        } catch (WahaException $exception) {
            // WAHA is unreachable: keep the last known status, show the problem.
            $account->last_error = mb_substr($exception->getMessage(), 0, 500);
            $account->save();
        }

        return $this->successResponse($this->payload());
    }

    public function qr(): JsonResponse
    {
        $this->ensureConfigured();
        $account = $this->account();
        try {
            $image = $this->waha->qrImage($account->session_name);
        } catch (WahaException $exception) {
            throw ValidationException::withMessages(['qr' => [mb_substr($exception->getMessage(), 0, 500)]]);
        }

        return $this->successResponse(['image' => $image]);
    }

    public function logout(Request $request): JsonResponse
    {
        $request->validate(['confirm' => ['required', 'accepted']]);
        $this->ensureConfigured();
        $account = $this->account();
        // Saved before calling WAHA so its status webhook is not read as an unexpected drop.
        $previous = $account->status;
        $account->status = 'stopped';
        $account->save();
        try {
            $this->waha->logout($account->session_name);
        } catch (WahaException $exception) {
            $account->status = $previous;
            $this->unreachable($account, $exception);
        }
        $account->phone_e164 = null;
        $account->last_error = null;
        $account->last_status_at = now();
        $account->save();

        return $this->successResponse($this->payload());
    }

    /**
     * @return array<string, mixed>
     */
    private function payload(): array
    {
        $tenantId = $this->tenantId();
        $account = WhatsappAccount::query()->where('tenant_id', $tenantId)->first();
        $start = now()->startOfMonth();
        $usedQuery = WhatsappMessage::query()
            ->where('tenant_id', $tenantId)
            ->whereIn('status', ['sent', 'delivered', 'read'])
            ->where('sent_at', '>=', $start);
        $used = (clone $usedQuery)->count();
        $confirmations = (clone $usedQuery)->where('type', WhatsappMessage::CONFIRMATION)->count();
        $reminders = (clone $usedQuery)->where('type', WhatsappMessage::REMINDER)->count();
        $failed = WhatsappMessage::query()
            ->where('tenant_id', $tenantId)
            ->where('status', 'failed')
            ->where('created_at', '>=', $start)
            ->count();
        $limit = $account?->monthly_limit;
        $messages = WhatsappMessage::query()
            ->where('tenant_id', $tenantId)
            ->latest()
            ->limit(20)
            ->get();

        return [
            'configured' => $this->waha->configured(),
            'server_enabled' => (bool) config('services.whatsapp.enabled'),
            'sending_blocked_by' => $this->notifier->sendingBlockedBy($tenantId),
            'account' => $account === null ? null : [
                'session_name' => $account->session_name,
                'status' => $account->status,
                'phone_masked' => $this->mask($account->phone_e164),
                'enabled' => $account->enabled,
                'confirmation_enabled' => $account->confirmation_enabled,
                'reminder_enabled' => $account->reminder_enabled,
                'last_status_at' => $account->last_status_at?->toIso8601String(),
                'last_error' => $account->last_error,
            ],
            'usage' => [
                'used' => $used,
                'limit' => $limit,
                'remaining' => $limit === null ? null : max(0, $limit - $used),
                'unlimited' => $limit === null,
                'confirmations' => $confirmations,
                'reminders' => $reminders,
                'failed' => $failed,
            ],
            'messages' => $messages->map(fn (WhatsappMessage $message): array => [
                'id' => $message->id,
                'type' => $message->type,
                'status' => $message->status,
                'phone_masked' => $this->mask($message->phone_e164),
                'scheduled_at' => $message->scheduled_at?->toIso8601String(),
                'sent_at' => $message->sent_at?->toIso8601String(),
                'skip_reason' => $message->skip_reason,
                'error' => $message->error,
            ])->all(),
        ];
    }

    private function account(): WhatsappAccount
    {
        $account = WhatsappAccount::query()->where('tenant_id', $this->tenantId())->first();
        if ($account === null) {
            throw ValidationException::withMessages(['session' => ['Connect WhatsApp before continuing.']]);
        }

        return $account;
    }

    private function unreachable(WhatsappAccount $account, WahaException $exception): never
    {
        $account->last_error = mb_substr($exception->getMessage(), 0, 500);
        $account->save();

        throw ValidationException::withMessages(['session' => [__('errors.whatsapp_unreachable')]]);
    }

    private function ensureConfigured(): void
    {
        if (! $this->waha->configured()) {
            throw ValidationException::withMessages(['whatsapp' => ['WhatsApp is not configured on the server yet.']]);
        }
    }

    private function tenantId(): string
    {
        return (string) app(CurrentTenant::class)->id();
    }

    private function sessionName(string $tenantId): string
    {
        return 'c'.substr(str_replace('-', '', $tenantId), 0, 20);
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
