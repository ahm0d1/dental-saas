<?php

namespace App\Support\Admin;

use App\Enums\SubscriptionStatus;
use App\Models\Subscription;
use Illuminate\Support\Carbon;

/**
 * One rule for "the clinic's subscription" everywhere in the platform admin:
 * the one covering today, otherwise the newest one.
 */
final class CurrentSubscription
{
    public const ENDING_SOON_DAYS = 7;

    public static function today(): string
    {
        return Carbon::now((string) config('clinic.timezone', 'Africa/Cairo'))->toDateString();
    }

    /**
     * @param  iterable<Subscription>  $subscriptions
     */
    public static function pick(iterable $subscriptions, string $today): ?Subscription
    {
        $newest = null;

        foreach ($subscriptions as $subscription) {
            if ($subscription->start_date->toDateString() <= $today && $today <= $subscription->end_date->toDateString()) {
                return $subscription;
            }

            if ($newest === null || $subscription->created_at?->gt($newest->created_at ?? $subscription->created_at)) {
                $newest = $subscription;
            }
        }

        return $newest;
    }

    /**
     * Days from today to the end date; negative once the period has ended.
     */
    public static function daysLeft(Subscription $subscription, string $today): int
    {
        return (int) Carbon::parse($today)->diffInDays(Carbon::parse($subscription->end_date->toDateString()), false);
    }

    public static function isOverdue(Subscription $subscription, string $today): bool
    {
        return $subscription->status === SubscriptionStatus::EXPIRED || self::daysLeft($subscription, $today) < 0;
    }

    /**
     * @return array<string, mixed>
     */
    public static function toArray(Subscription $subscription, string $today): array
    {
        return [
            'id' => $subscription->id,
            'plan_type' => $subscription->plan_type,
            'user_limit' => $subscription->plan()?->userLimit(),
            'status' => $subscription->status->value,
            'start_date' => $subscription->start_date->toDateString(),
            'end_date' => $subscription->end_date->toDateString(),
            'days_left' => self::daysLeft($subscription, $today),
            'marked_paid_at' => $subscription->marked_paid_at?->toIso8601String(),
            'amount' => $subscription->amount,
            'billing_cycle' => $subscription->billing_cycle?->value,
        ];
    }
}
