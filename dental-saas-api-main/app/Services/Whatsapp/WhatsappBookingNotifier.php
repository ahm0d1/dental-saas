<?php

namespace App\Services\Whatsapp;

use App\Enums\AppointmentStatus;
use App\Enums\ClinicModule;
use App\Enums\TenantStatus;
use App\Models\Appointment;
use App\Models\ClinicBookingSetting;
use App\Models\Tenant;
use App\Models\WhatsappAccount;
use App\Models\WhatsappMessage;
use App\Models\WhatsappPlatformSetting;
use App\Support\Phone\EgyptMobile;
use App\Support\Tenancy\TenantContext;
use Illuminate\Support\Carbon;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Log;

class WhatsappBookingNotifier
{
    public function onConfirmed(string $appointmentId): void
    {
        $this->safely(function () use ($appointmentId): void {
            if (! $this->serverEnabled()) {
                return;
            }

            $appointment = $this->appointment($appointmentId);
            if ($appointment === null || $appointment->source !== 'portal' || $appointment->status !== AppointmentStatus::SCHEDULED) {
                return;
            }

            if (! $this->clinicWhatsappEnabled((string) $appointment->tenant_id)) {
                return;
            }

            $settings = $this->settings();
            $account = WhatsappAccount::query()->where('tenant_id', $appointment->tenant_id)->first();
            $values = $this->values($appointment);
            $phone = $this->phone($appointment);

            if ($settings->confirmation_enabled && ($account === null || $account->confirmation_enabled)) {
                $this->queueMessage(
                    $appointment,
                    WhatsappMessage::CONFIRMATION,
                    'confirm:'.$appointment->id,
                    null,
                    WhatsappTemplates::render($settings->confirmation_template, $values),
                    $phone,
                    $account,
                );
            }

            $this->queueReminder($appointment);
        });
    }

    public function onCancelled(string $appointmentId): void
    {
        $this->safely(function () use ($appointmentId): void {
            WhatsappMessage::query()
                ->where('appointment_id', $appointmentId)
                ->whereIn('type', [WhatsappMessage::REMINDER, WhatsappMessage::CONFIRMATION])
                ->where('status', 'queued')
                ->update([
                    'status' => 'cancelled',
                    'skip_reason' => 'appointment_cancelled',
                    'updated_at' => now(),
                ]);
        });
    }

    public function enqueueStaffCancel(Appointment $appointment): ?WhatsappMessage
    {
        $appointment->loadMissing(['patient', 'tenant']);
        if ($appointment->source !== 'portal'
            || $appointment->status !== AppointmentStatus::CANCELLED
            || $appointment->cancelled_by_type !== 'staff') {
            return null;
        }

        $type = $appointment->confirmed_at === null
            ? WhatsappMessage::REJECTION
            : WhatsappMessage::CANCELLATION;
        $account = WhatsappAccount::query()->where('tenant_id', $appointment->tenant_id)->first();
        $phone = $this->phone($appointment);
        $status = 'queued';
        $reason = null;
        $consent = WhatsappConsent::blockReason($appointment);
        if ($phone === null) {
            $status = 'skipped';
            $reason = 'invalid_phone';
        } elseif ($consent !== null) {
            $status = 'skipped';
            $reason = $consent;
        } elseif (! $this->serverEnabled() || ! $this->settings()->enabled || ! $this->clinicWhatsappEnabled((string) $appointment->tenant_id) || $account === null || ! $account->enabled) {
            $status = 'skipped';
            $reason = 'whatsapp_disabled';
        }

        return $this->queueMessage(
            $appointment,
            $type,
            $type.':'.$appointment->id,
            null,
            $this->outcomeBody($appointment, $type),
            $phone,
            $account,
            $status,
            $reason,
        );
    }

    public function onRescheduled(string $appointmentId): void
    {
        $this->safely(function () use ($appointmentId): void {
            if (! $this->serverEnabled()) {
                return;
            }

            $appointment = $this->appointment($appointmentId);
            if ($appointment === null || $appointment->status !== AppointmentStatus::SCHEDULED) {
                $this->onCancelled($appointmentId);

                return;
            }

            $this->queueReminder($appointment);
        });
    }

    private function queueReminder(Appointment $appointment): void
    {
        WhatsappMessage::query()
            ->where('appointment_id', $appointment->id)
            ->where('type', WhatsappMessage::REMINDER)
            ->where('status', 'queued')
            ->where('idempotency_key', '!=', $this->reminderKey($appointment))
            ->update([
                'status' => 'cancelled',
                'skip_reason' => 'appointment_rescheduled',
                'updated_at' => now(),
            ]);

        $settings = $this->settings();
        $account = WhatsappAccount::query()->where('tenant_id', $appointment->tenant_id)->first();
        if (! $this->clinicWhatsappEnabled((string) $appointment->tenant_id) || ! $settings->reminder_enabled || ($account !== null && ! $account->reminder_enabled) || ! $this->reminderEligible($appointment)) {
            WhatsappMessage::query()
                ->where('appointment_id', $appointment->id)
                ->where('type', WhatsappMessage::REMINDER)
                ->where('status', 'queued')
                ->update([
                    'status' => 'cancelled',
                    'skip_reason' => 'not_eligible',
                    'updated_at' => now(),
                ]);

            return;
        }

        $this->queueMessage(
            $appointment,
            WhatsappMessage::REMINDER,
            $this->reminderKey($appointment),
            $appointment->scheduled_at->copy()->subHours(24),
            WhatsappTemplates::render($settings->reminder_template, $this->values($appointment)),
            $this->phone($appointment),
            $account,
        );
    }

    public function settings(): WhatsappPlatformSetting
    {
        $existing = WhatsappPlatformSetting::query()->first();
        if ($existing !== null) {
            return $existing;
        }

        return WhatsappPlatformSetting::query()->create([
            'enabled' => (bool) config('services.whatsapp.enabled'),
            'confirmation_enabled' => (bool) config('services.whatsapp.confirmation_enabled'),
            'reminder_enabled' => (bool) config('services.whatsapp.reminder_enabled'),
            'confirmation_template' => WhatsappTemplates::CONFIRMATION,
            'reminder_template' => WhatsappTemplates::REMINDER,
        ]);
    }

    private function queueMessage(
        Appointment $appointment,
        string $type,
        string $key,
        ?Carbon $scheduledAt,
        string $body,
        ?string $phone,
        ?WhatsappAccount $account,
        ?string $forcedStatus = null,
        ?string $forcedReason = null,
    ): WhatsappMessage {
        return DB::transaction(function () use ($appointment, $type, $key, $scheduledAt, $body, $phone, $account, $forcedStatus, $forcedReason): WhatsappMessage {
            $existing = WhatsappMessage::query()->where('idempotency_key', $key)->lockForUpdate()->first();
            if ($existing !== null) {
                if ($type === WhatsappMessage::REMINDER && $existing->status === 'cancelled' && $existing->sent_at === null) {
                    $existing->fill([
                        'status' => 'queued',
                        'skip_reason' => null,
                        'error' => null,
                        'scheduled_at' => $scheduledAt,
                        'body' => $body,
                        'phone_e164' => $phone,
                        'chat_id' => $phone === null ? null : ltrim($phone, '+').'@c.us',
                        'session_name' => $account?->session_name,
                    ])->save();
                }

                return $existing;
            }

            $status = $forcedStatus ?? 'queued';
            $reason = $forcedReason;
            if ($forcedStatus === null && $phone === null) {
                $status = 'skipped';
                $reason = 'invalid_phone';
            }

            return WhatsappMessage::query()->create([
                'tenant_id' => $appointment->tenant_id,
                'appointment_id' => $appointment->id,
                'type' => $type,
                'idempotency_key' => $key,
                'phone_e164' => $phone,
                'chat_id' => $phone === null ? null : ltrim($phone, '+').'@c.us',
                'session_name' => $account?->session_name,
                'body' => $body,
                'scheduled_at' => $scheduledAt,
                'status' => $status,
                'skip_reason' => $reason,
            ]);
        });
    }

    private function outcomeBody(Appointment $appointment, string $type): string
    {
        $setting = $this->clinicSetting($appointment);
        $english = $appointment->portal_locale === 'en';
        $local = $this->localTime($appointment, $setting)->locale($english ? 'en' : 'ar');
        $name = (string) ($appointment->submitted_name ?: $appointment->patient?->full_name ?: '');
        $clinic = $this->clinicName($appointment, $setting);
        $slug = is_string($setting?->slug) ? $setting->slug : '';
        $link = rtrim((string) config('app.frontend_url'), '/').'/book/'.$slug;
        $contact = trim((string) ($setting->contact_phone ?? ''));
        $date = $local->translatedFormat($english ? 'l, j F Y' : 'l j F Y');
        $time = $local->translatedFormat('g:i A');

        $text = match (true) {
            $type === WhatsappMessage::CANCELLATION && $english => "Hello {$name}, your appointment at {$clinic} on {$date} at {$time} has been cancelled. To book a new time: {$link}",
            $type === WhatsappMessage::CANCELLATION => "مرحبًا {$name}، تم إلغاء موعدك في {$clinic} يوم {$date} الساعة {$time}. لحجز موعد جديد: {$link}",
            $english => "Hello {$name}, sorry, we couldn't accept your booking request at {$clinic} for {$date} at {$time}. You can choose another time: {$link}",
            default => "مرحبًا {$name}، نعتذر، لم نتمكن من قبول طلب حجزك في {$clinic} يوم {$date} الساعة {$time}. يمكنك اختيار موعد آخر: {$link}",
        };

        if ($contact !== '') {
            $text .= $english ? " or call {$contact}" : " أو اتصل على {$contact}";
        }

        return $text;
    }

    private function reminderEligible(Appointment $appointment): bool
    {
        return $appointment->scheduled_at->greaterThan(now()->addHours(24));
    }

    private function reminderKey(Appointment $appointment): string
    {
        return 'remind:'.$appointment->id.':'.$appointment->scheduled_at->copy()->utc()->format('YmdHi');
    }

    private function phone(Appointment $appointment): ?string
    {
        $raw = $appointment->patient?->phone ?: $appointment->submitted_phone_e164;

        return EgyptMobile::tryNormalize(is_string($raw) ? $raw : null);
    }

    /**
     * @return array<string, string>
     */
    private function values(Appointment $appointment): array
    {
        $setting = $this->clinicSetting($appointment);
        $local = $this->localTime($appointment, $setting)->locale('ar');

        return [
            'patient_name' => (string) ($appointment->patient?->full_name ?: $appointment->submitted_name ?: ''),
            'clinic_name' => $this->clinicName($appointment, $setting),
            'appointment_date' => $local->translatedFormat('l j F Y'),
            // "5:30 م" instead of the English "5:30 PM".
            'appointment_time' => $local->translatedFormat('g:i A'),
            // Templates say "مع {{doctor_name}}"; never leave "مع ." when no doctor is set.
            'doctor_name' => (string) ($appointment->doctor?->name ?: 'الطبيب'),
        ];
    }

    private function clinicSetting(Appointment $appointment): ?ClinicBookingSetting
    {
        return TenantContext::run(
            (string) $appointment->tenant_id,
            fn (): ?ClinicBookingSetting => ClinicBookingSetting::query()->first()
        );
    }

    /** The clinic's own time zone, so 11:00 in Cairo never reads as 09:00. */
    private function localTime(Appointment $appointment, ?ClinicBookingSetting $setting): Carbon
    {
        $zone = $setting?->timezone ?: (string) config('clinic.timezone', 'Africa/Cairo');

        return $appointment->scheduled_at->copy()->timezone($zone);
    }

    /** The name the clinic shows patients (booking page name), else the account name. */
    private function clinicName(Appointment $appointment, ?ClinicBookingSetting $setting): string
    {
        return (string) ($setting?->public_name ?: $appointment->tenant?->name ?: '');
    }

    private function appointment(string $id): ?Appointment
    {
        $tenantId = Appointment::query()->withoutGlobalScopes()->whereKey($id)->value('tenant_id');
        if (! is_string($tenantId) || $tenantId === '') {
            return null;
        }

        return TenantContext::run($tenantId, function () use ($id): ?Appointment {
            return Appointment::query()->with(['patient', 'doctor', 'tenant'])->find($id);
        });
    }

    /**
     * The text as it should read now. The sender calls this right before sending, so a
     * changed patient, doctor, time or template never goes out with old details.
     */
    public function bodyFor(Appointment $appointment, string $type): string
    {
        return TenantContext::run((string) $appointment->tenant_id, function () use ($appointment, $type): string {
            $appointment->loadMissing(['patient', 'doctor', 'tenant']);

            return match ($type) {
                WhatsappMessage::CONFIRMATION => WhatsappTemplates::render($this->settings()->confirmation_template, $this->values($appointment)),
                WhatsappMessage::REMINDER => WhatsappTemplates::render($this->settings()->reminder_template, $this->values($appointment)),
                default => $this->outcomeBody($appointment, $type),
            };
        });
    }

    public function clinicActive(string $tenantId): bool
    {
        $status = Tenant::query()->whereKey($tenantId)->value('status');

        return ($status instanceof TenantStatus ? $status : TenantStatus::tryFrom((string) $status)) === TenantStatus::ACTIVE;
    }

    /**
     * The first switch that stops this clinic's WhatsApp messages, or null when
     * sending is on. Shown on the clinic and admin pages so nobody has to guess.
     */
    public function sendingBlockedBy(string $tenantId): ?string
    {
        if (! $this->serverEnabled()) {
            return 'server_disabled';
        }
        if (! $this->settings()->enabled) {
            return 'platform_disabled';
        }
        if (! $this->clinicActive($tenantId)) {
            return 'clinic_suspended';
        }
        if (! $this->clinicWhatsappEnabled($tenantId)) {
            return 'clinic_whatsapp_off';
        }
        $account = WhatsappAccount::query()->where('tenant_id', $tenantId)->first();
        if ($account !== null && ! $account->enabled) {
            return 'account_disabled';
        }
        if ($account === null || $account->status !== 'working') {
            return 'not_connected';
        }

        return null;
    }

    /**
     * The clinic has the WhatsApp module and its own switch is on.
     */
    public function clinicWhatsappEnabled(string $tenantId): bool
    {
        if (Tenant::query()->find($tenantId)?->moduleEnabled(ClinicModule::WHATSAPP) !== true) {
            return false;
        }

        return (bool) TenantContext::run(
            $tenantId,
            fn (): mixed => ClinicBookingSetting::query()->value('whatsapp_enabled')
        );
    }

    private function serverEnabled(): bool
    {
        return (bool) config('services.whatsapp.enabled') && (bool) config('services.waha.key');
    }

    private function safely(callable $callback): void
    {
        try {
            $callback();
        } catch (\Throwable $exception) {
            Log::warning('WhatsApp booking hook failed', ['error' => $exception->getMessage()]);
        }
    }
}
