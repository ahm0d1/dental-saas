<?php

return [

    /*
    |--------------------------------------------------------------------------
    | Clinic wall-clock timezone
    |--------------------------------------------------------------------------
    |
    | Working hours (open/close) are stored as local HH:mm strings. Instants
    | such as appointment scheduled_at are converted to this timezone before
    | comparing against those hours. Application timezone (config app.timezone)
    | remains UTC for storage.
    |
    */

    'timezone' => env('CLINIC_TIMEZONE', 'Africa/Cairo'),

    /*
    |--------------------------------------------------------------------------
    | Treasury automatic close
    |--------------------------------------------------------------------------
    |
    | The treasury day closes by itself this many minutes after the clinic's
    | closing time, so a late last patient still lands on the same day.
    |
    */

    'treasury_auto_close_grace_minutes' => (int) env('TREASURY_AUTO_CLOSE_GRACE_MINUTES', 30),

    /*
    |--------------------------------------------------------------------------
    | Treasury close by reception
    |--------------------------------------------------------------------------
    |
    | Someone without treasury:history (reception) may close the day by hand
    | only from this many minutes before the clinic's closing time, and only
    | together with the blind cash count. The owner may close at any time.
    |
    */

    'treasury_reception_close_window_minutes' => (int) env('TREASURY_RECEPTION_CLOSE_WINDOW_MINUTES', 30),

    /*
    |--------------------------------------------------------------------------
    | Clinic deletion
    |--------------------------------------------------------------------------
    |
    | A clinic can be deleted only after it has been suspended at least this
    | many days. Inactive clinics with no suspended_at are not eligible.
    |
    */

    'deletion_suspension_days' => 7,

];
