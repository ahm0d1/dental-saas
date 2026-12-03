<?php

namespace App\Providers;

use App\Auth\TenantAwareUserProvider;
use App\Models\PersonalAccessToken;
use App\Models\User;
use App\Support\Roles\ClinicPermissionCatalog;
use App\Support\Roles\ClinicPermissionGate;
use App\Support\Tenancy\CurrentTenant;
use Illuminate\Cache\RateLimiting\Limit;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\Auth;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Gate;
use Illuminate\Support\Facades\Log;
use Illuminate\Support\Facades\RateLimiter;
use Illuminate\Support\ServiceProvider;
use Illuminate\Support\Str;
use Laravel\Sanctum\Sanctum;

class AppServiceProvider extends ServiceProvider
{
    /**
     * Register any application services.
     */
    public function register(): void
    {
        $this->app->singleton(CurrentTenant::class);
        $this->app->scoped(ClinicPermissionGate::class);
    }

    /**
     * Bootstrap any application services.
     */
    public function boot(): void
    {
        Gate::define('canChangePrice', function (User $user): bool {
            if ($user->isOwner()) {
                return true;
            }

            foreach ($user->currentClinicRoleNames() as $role) {
                if (! isset(ClinicPermissionCatalog::baseline()[$role])) {
                    continue;
                }

                $baseline = ClinicPermissionCatalog::baseline()[$role]['treatment:change_price'] ?? false;

                if ($user->clinicCan('treatment:change_price', $baseline)) {
                    return true;
                }
            }

            return false;
        });

        Model::preventLazyLoading(! app()->isProduction());

        Sanctum::usePersonalAccessTokenModel(PersonalAccessToken::class);

        Auth::provider('tenant_aware_eloquent', function ($app, array $config) {
            return new TenantAwareUserProvider($app['hash'], $config['model']);
        });

        $portalLimit = function (callable $makeLimit): Limit {
            if (config('services.booking.disable_portal_rate_limits')) {
                return Limit::none();
            }

            return $makeLimit();
        };

        RateLimiter::for('portal-availability', fn (Request $request) => $portalLimit(
            fn () => Limit::perMinute(60)->by('portal-availability|'.$request->ip())
        ));

        RateLimiter::for('portal-holds', fn (Request $request) => $portalLimit(
            fn () => Limit::perMinutes(10, 20)->by('portal-holds|'.$request->ip())
        ));

        RateLimiter::for('portal-submit', fn (Request $request) => $portalLimit(
            fn () => Limit::perHour(5)->by('portal-submit|'.$request->ip())
        ));

        RateLimiter::for('portal-manage', fn (Request $request) => $portalLimit(
            fn () => Limit::perMinute(30)->by('portal-manage|'.$request->ip())
        ));

        RateLimiter::for('login', function (Request $request) {
            $key = Str::lower($request->input('email')).'|'.$request->ip();

            return Limit::perMinute(5)->by($key);
        });

        RateLimiter::for('admin-mutations', function (Request $request) {
            $actor = (string) ($request->user()?->getAuthIdentifier() ?: $request->ip());

            return Limit::perMinute(20)->by('admin-mutations|'.$actor);
        });

        RateLimiter::for('admin-export', function (Request $request) {
            $actor = (string) ($request->user()?->getAuthIdentifier() ?: $request->ip());

            return Limit::perMinute(3)->by('admin-export|'.$actor);
        });

        RateLimiter::for('patient-import', function (Request $request) {
            $actor = (string) ($request->user()?->getAuthIdentifier() ?: $request->ip());
            $attempts = max(1, (int) config('patient_import.rateLimitAttempts', 10));
            $minutes = max(1, (int) config('patient_import.rateLimitDecayMinutes', 10));

            return Limit::perMinutes($minutes, $attempts)->by('patient-import|'.$actor);
        });

        DB::whenQueryingForLongerThan(
            (int) config('performance.slow_query_threshold_ms', 500),
            function ($connection, $event): void {
                if (! config('performance.request_timing_enabled')) {
                    return;
                }

                Log::warning('Slow query', [
                    'sql' => $event->sql,
                    'duration_ms' => $event->time,
                ]);
            }
        );
    }
}
