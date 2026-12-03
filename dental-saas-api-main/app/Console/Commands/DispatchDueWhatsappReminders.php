<?php

namespace App\Console\Commands;

use App\Models\WhatsappMessage;
use App\Services\Whatsapp\WhatsappBookingNotifier;
use App\Services\Whatsapp\WhatsappMessageSender;
use Illuminate\Console\Command;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Sleep;

/**
 * The only place that talks to WAHA for patient messages. Requests just add
 * rows to whatsapp_messages; this runs every minute from the scheduler and
 * sends what is due, so shared hosting needs no queue worker.
 */
class DispatchDueWhatsappReminders extends Command
{
    protected $signature = 'whatsapp:dispatch-due';

    protected $description = 'Send due WhatsApp messages from the outbox, spacing messages from the same clinic number.';

    /** Most messages one clinic number sends per run (per minute). */
    public const PER_CLINIC = 8;

    /** Random gap between two messages from the same number, in milliseconds. */
    public const GAP_MIN_MS = 3000;

    public const GAP_MAX_MS = 8000;

    /** Stop picking new messages after this long so the next run can start on time. */
    private const BUDGET_SECONDS = 45;

    /** A row left in "processing" longer than this was interrupted mid-send. */
    private const STUCK_MINUTES = 10;

    private const BATCH = 200;

    public function handle(WhatsappMessageSender $sender, WhatsappBookingNotifier $notifier): int
    {
        if (! config('services.whatsapp.enabled')) {
            return self::SUCCESS;
        }

        $this->markInterrupted();

        $started = microtime(true);
        $lastSentAt = [];
        $lanes = $this->dueLanes($notifier);

        while ($lanes !== []) {
            foreach (array_keys($lanes) as $tenantId) {
                if (microtime(true) - $started > self::BUDGET_SECONDS) {
                    break 2;
                }

                $messageId = array_shift($lanes[$tenantId]);
                if ($lanes[$tenantId] === []) {
                    unset($lanes[$tenantId]);
                }

                $this->waitForGap($lastSentAt[$tenantId] ?? null);
                if ($sender->send($messageId)) {
                    $lastSentAt[$tenantId] = microtime(true);
                }
            }
        }

        return self::SUCCESS;
    }

    /**
     * Due message ids grouped per clinic, notices before reminders, oldest first.
     *
     * @return array<string, list<string>>
     */
    private function dueLanes(WhatsappBookingNotifier $notifier): array
    {
        $settings = $notifier->settings();

        // Rank inside each clinic so one busy clinic cannot fill the whole batch.
        $due = WhatsappMessage::query()
            ->select(['id', 'tenant_id'])
            ->selectRaw("row_number() over (partition by tenant_id order by case when type = 'reminder' then 1 else 0 end, coalesce(scheduled_at, created_at)) as lane_rank")
            ->where('status', 'queued')
            ->where(fn ($query) => $query->whereNull('scheduled_at')->orWhere('scheduled_at', '<=', now()))
            // Paused reminders wait in the outbox until reminders are switched back on.
            ->when(! $settings->enabled || ! $settings->reminder_enabled, fn ($query) => $query->where('type', '!=', WhatsappMessage::REMINDER));

        return DB::query()
            ->fromSub($due, 'due')
            ->where('lane_rank', '<=', self::PER_CLINIC)
            ->orderBy('lane_rank')
            ->limit(self::BATCH)
            ->get()
            ->groupBy('tenant_id')
            ->map(fn ($rows): array => $rows->pluck('id')->map(fn ($id): string => (string) $id)->values()->all())
            ->all();
    }

    private function waitForGap(?float $lastSentAt): void
    {
        if ($lastSentAt === null) {
            return;
        }

        $gapMs = random_int(self::GAP_MIN_MS, self::GAP_MAX_MS);
        $elapsedMs = (int) ((microtime(true) - $lastSentAt) * 1000);
        if ($elapsedMs < $gapMs) {
            Sleep::for($gapMs - $elapsedMs)->milliseconds();
        }
    }

    /**
     * The process died between claiming and finishing. It may already have been
     * sent, so it is marked failed (staff can resend) instead of sent again.
     */
    private function markInterrupted(): void
    {
        WhatsappMessage::query()
            ->where('status', 'processing')
            ->where('updated_at', '<', now()->subMinutes(self::STUCK_MINUTES))
            ->update([
                'status' => 'failed',
                'skip_reason' => 'interrupted',
                'updated_at' => now(),
            ]);
    }
}
