<?php

namespace App\Providers;

use Illuminate\Support\Facades\Broadcast;
use Illuminate\Support\ServiceProvider;

class BroadcastServiceProvider extends ServiceProvider
{
    /**
     * Bootstrap any application services.
     */
    public function boot(): void
    {
        // tenant: a deactivated user, a revoked membership or a platform admin token never reaches the channel checks.
        Broadcast::routes(['middleware' => ['auth:sanctum', 'tenant']]);

        require base_path('routes/channels.php');
    }
}
