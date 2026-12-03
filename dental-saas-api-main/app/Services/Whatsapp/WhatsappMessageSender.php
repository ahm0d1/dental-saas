<?php

namespace App\Services\Whatsapp;

use App\Enums\AppointmentStatus;
use App\Models\Appointment;
use App\Models\WhatsappAccount;
use App\Models\WhatsappMessage;
use App\Support\Phone\EgyptMobile;
use App\Support\Tenancy\TenantContext;
use Illuminate\Support\Carbon;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Log;

/**
 * Sends one queued row from whatsapp_messages (the outbox).
 *
 * Only whatsapp:dispatch-due calls this, so no HTTP request waits on WAHA.
 * When WAHA or the clinic's number is down the row stays queued and is tried
 * again every RETRY_MINUTES until its deadline (see deadline()).
 */
class WhatsappMessageSender
{
    public const RETRY_MINUTES = 5;

    /** A reminder that has not gone out by this many hours before the visit is dropped. */
    public const REMINDER_CUTOFF_HOURS = 2;

    /** @var array<string, bool> account id => session is working (checked once per run) */
    private array $sessionWorking = [];

    public function __construct(
        private readonly WahaClient $waha,
        private readonly WhatsappBookingNotifier $notifier,
        private readonly WhatsappSessionTracker $sessions,
    ) {}

    /**
     * Returns true when WAHA was asked to send, so the caller can space the next message.
     */
    public function send(string $messageId): bool
    {
        $message = $this->claim($messageId);
        if ($message === null) {
            return false;
        }

        try {
            $decision = $this->decision($message);
            if ($decision !== null) {
                $this->finish($message, $decision['status'], $decision['reason']);

                return false;
            }

            $result = $this->waha->sendText((string) $message->session_name, (string) $message->chat_id, $message->body);
        } catch (WahaException $exception) {
            $this->failSend($message, $exception);

            return true;
        } catch (\Throwable $exception) {
            Log::error('WhatsApp send failed unexpectedly', ['message_id' => $message->id, 'error' => $exception->getMessage()]);
            $message->error = mb_substr($exception->getMessage(), 0, 500);
            $this->finish($message, 'failed', 'unexpected_error');

            return false;
        }

        $message->waha_message_id = $result['id'];
        $message->sent_at = now();
        $this->finish($message, 'sent', null);

        return true;
    }

    private function claim(string $messageId): ?WhatsappMessage
    {
        return DB::transaction(function () use ($messageId): ?WhatsappMessage {
            $message = WhatsappMessage::query()->whereKey($messageId)->lockForUpdate()->first();
            if ($message === null || $message->status !== 'queued') {
                return null;
            }
            $message->status = 'processing';
            $message->attempts = $message->attempts + 1;
            $message->save();

            return $message;
        });
    }

    /**
     * @return array{status: string, reason: string}|null null means "send now"
     */
    private function decision(WhatsappMessage $message): ?array
    {
        if (! config('services.whatsapp.enabled') || ! $this->waha->configured()) {
            return ['status' => 'skipped', 'reason' => 'whatsapp_disabled'];
        }

        $outcome = $this->isOutcome($message);
        $settings = $this->notifier->settings();
        if (! $settings->enabled) {
            return ['status' => 'skipped', 'reason' => $outcome ? 'whatsapp_disabled' : 'globally_disabled'];
        }
        if ($message->type === WhatsappMessage::CONFIRMATION && ! $settings->confirmation_enabled) {
            return ['status' => 'skipped', 'reason' => 'confirmations_disabled'];
        }
        if ($message->type === WhatsappMessage::REMINDER && ! $settings->reminder_enabled) {
            return ['status' => 'skipped', 'reason' => 'reminders_disabled'];
        }

        if (! $this->notifier->clinicActive((string) $message->tenant_id)) {
            return ['status' => 'skipped', 'reason' => 'clinic_suspended'];
        }

        if (! $this->notifier->clinicWhatsappEnabled((string) $message->tenant_id)) {
            return ['status' => 'skipped', 'reason' => 'whatsapp_disabled'];
        }

        $account = WhatsappAccount::query()->where('tenant_id', $message->tenant_id)->first();
        if ($account === null || ! $account->enabled) {
            return ['status' => 'skipped', 'reason' => $outcome ? 'whatsapp_disabled' : 'clinic_disabled'];
        }
        if ($message->type === WhatsappMessage::CONFIRMATION && ! $account->confirmation_enabled) {
            return ['status' => 'skipped', 'reason' => 'confirmations_disabled'];
        }
        if ($message->type === WhatsappMessage::REMINDER && ! $account->reminder_enabled) {
            return ['status' => 'skipped', 'reason' => 'reminders_disabled'];
        }
        if ($account->monthly_limit !== null && $this->monthUsage((string) $message->tenant_id) >= $account->monthly_limit) {
            return ['status' => 'skipped', 'reason' => 'monthly_limit'];
        }

        $appointment = TenantContext::run((string) $message->tenant_id, function () use ($message): ?Appointment {
            return Appointment::query()->with('patient')->find($message->appointment_id);
        });
        if ($appointment === null) {
            return ['status' => 'skipped', 'reason' => 'appointment_ineligible'];
        }
        if ($outcome) {
            if ($appointment->status !== AppointmentStatus::CANCELLED) {
                return ['status' => 'skipped', 'reason' => 'appointment_ineligible'];
            }
        } else {
            if ($appointment->status !== AppointmentStatus::SCHEDULED) {
                return ['status' => 'skipped', 'reason' => 'appointment_ineligible'];
            }
            if (now()->gte($appointment->scheduled_at)) {
                return ['status' => 'skipped', 'reason' => 'appointment_started'];
            }
        }
        $consent = WhatsappConsent::blockReason($appointment);
        if ($consent !== null) {
            return ['status' => 'skipped', 'reason' => $consent];
        }
        if (now()->gte($this->deadline($message, $appointment))) {
            return ['status' => 'skipped', 'reason' => 'too_late'];
        }

        $phone = EgyptMobile::tryNormalize($appointment->patient?->phone ?: $appointment->submitted_phone_e164);
        if ($phone === null) {
            $message->phone_e164 = null;
            $message->chat_id = null;

            return ['status' => 'skipped', 'reason' => 'invalid_phone'];
        }
        $message->phone_e164 = $phone;
        $message->chat_id = ltrim($phone, '+').'@c.us';

        if (! $this->sessionWorking($account)) {
            return $this->retryOrFail($message, $appointment, 'waiting_session', 'session_disconnected');
        }

        $message->session_name = $account->session_name;
        $message->body = $this->notifier->bodyFor($appointment, (string) $message->type);

        return null;
    }

    /**
     * Asks WAHA once per run per clinic whether the number is connected.
     */
    private function sessionWorking(WhatsappAccount $account): bool
    {
        if (array_key_exists($account->id, $this->sessionWorking)) {
            return $this->sessionWorking[$account->id];
        }

        try {
            // WAHA no longer knowing the session means it must be connected again.
            $session = $this->waha->findSession((string) $account->session_name)
                ?? ['status' => 'stopped', 'phone_e164' => null];
            $this->sessions->record($account, $session['status'], $session['phone_e164']);
        } catch (WahaException $exception) {
            // WAHA itself is unreachable; keep the last known status and retry later.
            $account->last_error = mb_substr($exception->getMessage(), 0, 500);
            $account->last_status_at = now();
            $account->save();

            return $this->sessionWorking[$account->id] = false;
        }

        return $this->sessionWorking[$account->id] = $session['status'] === 'working';
    }

    /**
     * Reminders stop REMINDER_CUTOFF_HOURS before the visit; other messages at the visit.
     */
    private function deadline(WhatsappMessage $message, Appointment $appointment): Carbon
    {
        $start = $appointment->scheduled_at->copy();

        return $message->type === WhatsappMessage::REMINDER
            ? $start->subHours(self::REMINDER_CUTOFF_HOURS)
            : $start;
    }

    /**
     * @return array{status: string, reason: string}
     */
    private function retryOrFail(WhatsappMessage $message, ?Appointment $appointment, string $waitReason, string $failReason): array
    {
        $next = now()->addMinutes(self::RETRY_MINUTES);
        if ($appointment === null || $next->gte($this->deadline($message, $appointment))) {
            return ['status' => 'failed', 'reason' => $failReason];
        }

        $message->scheduled_at = $next;

        return ['status' => 'queued', 'reason' => $waitReason];
    }

    private function failSend(WhatsappMessage $message, WahaException $exception): void
    {
        $message->error = mb_substr($exception->getMessage(), 0, 500);

        // WAHA may have sent it before the timeout, so never resend automatically.
        if ($exception->ambiguous) {
            $this->finish($message, 'failed', 'ambiguous_timeout');

            return;
        }

        if (! $exception->temporary) {
            $this->finish($message, 'failed', 'waha_rejected');

            return;
        }

        $appointment = TenantContext::run((string) $message->tenant_id, function () use ($message): ?Appointment {
            return Appointment::query()->find($message->appointment_id);
        });
        $retry = $this->retryOrFail($message, $appointment, 'waha_unavailable', 'waha_unavailable');
        $this->finish($message, $retry['status'], $retry['reason']);
    }

    private function finish(WhatsappMessage $message, string $status, ?string $reason): void
    {
        $message->status = $status;
        $message->skip_reason = $reason;
        $message->save();
    }

    private function isOutcome(WhatsappMessage $message): bool
    {
        return in_array($message->type, [WhatsappMessage::CANCELLATION, WhatsappMessage::REJECTION], true);
    }

    private function monthUsage(string $tenantId): int
    {
        return WhatsappMessage::query()
            ->where('tenant_id', $tenantId)
            ->whereIn('status', ['sent', 'delivered', 'read'])
            ->where('sent_at', '>=', now()->startOfMonth())
            ->count();
    }
}
