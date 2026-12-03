<?php

return [

    /*
    |--------------------------------------------------------------------------
    | Third Party Services
    |--------------------------------------------------------------------------
    |
    | This file is for storing the credentials for third party services such
    | as Mailgun, Postmark, AWS and more. This file provides the de facto
    | location for this type of information, allowing packages to have
    | a conventional file to locate the various service credentials.
    |
    */

    'postmark' => [
        'key' => env('POSTMARK_API_KEY'),
    ],

    'resend' => [
        'key' => env('RESEND_API_KEY'),
    ],

    'ses' => [
        'key' => env('AWS_ACCESS_KEY_ID'),
        'secret' => env('AWS_SECRET_ACCESS_KEY'),
        'region' => env('AWS_DEFAULT_REGION', 'us-east-1'),
    ],

    'turnstile' => [
        'site_key' => env('TURNSTILE_SITE_KEY'),
        'secret' => env('TURNSTILE_SECRET_KEY'),
    ],

    'waha' => [
        'base_url' => rtrim((string) env('WAHA_BASE_URL', ''), '/'),
        'key' => env('WAHA_API_KEY'),
        'engine' => env('WAHA_ENGINE', 'NOWEB'),
        'webhook_secret' => env('WAHA_WEBHOOK_SECRET'),
        'webhook_url' => env('WAHA_WEBHOOK_URL'),
        'timeout' => (int) env('WAHA_TIMEOUT', 10),
    ],

    'booking' => [
        'phone_attempts_per_day' => (int) env('BOOKING_PHONE_ATTEMPTS_PER_DAY', 5),
        'disable_portal_rate_limits' => filter_var(env('BOOKING_DISABLE_PORTAL_RATE_LIMITS', false), FILTER_VALIDATE_BOOL),
    ],

    'whatsapp' => [
        'enabled' => (bool) env('WHATSAPP_ENABLED', false),
        'confirmation_enabled' => (bool) env('WHATSAPP_CONFIRMATION_ENABLED', false),
        'reminder_enabled' => (bool) env('WHATSAPP_REMINDER_ENABLED', false),
    ],

    'slack' => [
        'notifications' => [
            'bot_user_oauth_token' => env('SLACK_BOT_USER_OAUTH_TOKEN'),
            'channel' => env('SLACK_BOT_USER_DEFAULT_CHANNEL'),
        ],
    ],

];
