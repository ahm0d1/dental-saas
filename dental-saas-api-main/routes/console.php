<?php

use Illuminate\Foundation\Inspiring;
use Illuminate\Support\Facades\Artisan;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Schedule;

Artisan::command('inspire', function () {
    $this->comment(Inspiring::quote());
})->purpose('Display an inspiring quote');

Schedule::command('sanctum:prune-expired --hours=24')->daily();
Schedule::command('bookings:expire-pending')->everyMinute()->withoutOverlapping();
Schedule::command('treasury:auto-close')->everyFiveMinutes()->withoutOverlapping();
// Sends the WhatsApp outbox (up to ~45s per run), after the other per-minute commands so it does not delay them.
Schedule::command('whatsapp:dispatch-due')->everyMinute()->withoutOverlapping(10);
Schedule::command('subscriptions:expire')->daily();
Schedule::call(fn () => DB::table('idempotency_keys')->where('created_at', '<', now()->subDay())->delete())
    ->daily()
    ->name('idempotency-keys:prune');
