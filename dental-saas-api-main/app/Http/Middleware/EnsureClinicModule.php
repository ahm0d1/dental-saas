<?php

namespace App\Http\Middleware;

use App\Enums\ClinicModule;
use App\Models\Tenant;
use App\Models\User;
use App\Support\Roles\ClinicPermissionGate;
use Closure;
use Illuminate\Http\Request;
use Symfony\Component\HttpFoundation\Response;

/**
 * Closes a module's routes for a clinic that does not have it, the owner included.
 * Runs after `tenant`, which already loaded the clinic.
 */
class EnsureClinicModule
{
    public function __construct(private readonly ClinicPermissionGate $gate) {}

    public function handle(Request $request, Closure $next, string $module): Response
    {
        $user = $request->user();
        $tenant = $user instanceof User ? $this->gate->clinicOf($user) : null;

        if ($tenant instanceof Tenant && ! $tenant->moduleEnabled(ClinicModule::from($module))) {
            return response()->json([
                'status' => 'error',
                'message' => __('errors.module_disabled'),
                'code' => 'module_disabled',
            ], 403);
        }

        return $next($request);
    }

    public static function using(ClinicModule $module): string
    {
        return 'clinic.module:'.$module->value;
    }
}
