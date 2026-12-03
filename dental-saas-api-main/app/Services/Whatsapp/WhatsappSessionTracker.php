<?php

namespace App\Services\Whatsapp;

use App\Models\StaffNotification;
use App\Models\WhatsappAccount;
use App\Support\Tenancy\TenantContext;

/**
 * Saves a clinic number's connection status and tells the clinic when a
 * working number drops, so reminders do not silently stop.
 */
class WhatsappSessionTracker
{
    public const ALERT_TYPE = 'whatsapp.disconnected';

    /** Statuses that need someone to reconnect the number. */
    private const NEEDS_ACTION = ['failed', 'scan_qr', 'stopped'];

    public function record(WhatsappAccount $account, string $status, ?string $phone = null): void
    {
        $previous = $account->status;
        $account->status = $status;
        if ($phone !== null) {
            $account->phone_e164 = $phone;
        }
        if ($status === 'working') {
            $account->last_error = null;
        }
        $account->last_status_at = now();
        $account->save();

        if ($previous === 'working' && in_array($status, self::NEEDS_ACTION, true)) {
            $this->alert((string) $account->tenant_id);
        }
    }

    /**
     * One unread alert at a time; a new one appears only after staff read the last.
     */
    private function alert(string $tenantId): void
    {
        TenantContext::run($tenantId, function (): void {
            $open = StaffNotification::query()
                ->where('type', self::ALERT_TYPE)
                ->whereNull('read_at')
                ->exists();
            if (! $open) {
                StaffNotification::query()->create([
                    'type' => self::ALERT_TYPE,
                    'entity_id' => null,
                    'body' => '',
                ]);
            }
        });
    }
}
