<?php

namespace App\Enums;

/**
 * Plans sold today. Older subscriptions may hold other plan text; the column stays a string.
 * User limits are information for the platform admin; nothing enforces them yet.
 */
enum SubscriptionPlan: string
{
    case SOLO = 'solo';
    case BASIC = 'basic';
    case ADVANCED = 'advanced';
    case FOUNDER = 'founder';

    /**
     * Null means no limit (founder offer).
     */
    public function userLimit(): ?int
    {
        return match ($this) {
            self::SOLO => 3,
            self::BASIC => 6,
            self::ADVANCED => 15,
            self::FOUNDER => null,
        };
    }
}
