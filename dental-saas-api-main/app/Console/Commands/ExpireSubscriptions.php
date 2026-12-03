<?php

namespace App\Console\Commands;

use App\Enums\SubscriptionStatus;
use App\Models\Subscription;
use App\Support\Admin\CurrentSubscription;
use Illuminate\Console\Command;
use Illuminate\Support\Facades\Log;

/**
 * Marks subscriptions whose end date has passed (clinic calendar day) as expired.
 * It never suspends a clinic: suspension stays the platform admin's decision.
 */
class ExpireSubscriptions extends Command
{
    protected $signature = 'subscriptions:expire';

    protected $description = 'Mark subscriptions that ended before today as expired';

    public function handle(): int
    {
        $today = CurrentSubscription::today();

        $count = Subscription::query()
            ->whereIn('status', [SubscriptionStatus::ACTIVE->value, SubscriptionStatus::TRIAL->value])
            ->whereDate('end_date', '<', $today)
            ->update(['status' => SubscriptionStatus::EXPIRED->value, 'updated_at' => now()]);

        if ($count > 0) {
            Log::info('Subscriptions expired.', ['count' => $count, 'today' => $today]);
        }

        $this->info("Expired {$count} subscription(s).");

        return self::SUCCESS;
    }
}
