<?php

namespace App\Http\Middleware;

use App\Enums\TenantStatus;
use App\Models\Tenant;
use App\Support\Tenancy\CurrentTenant;
use Closure;
use Illuminate\Http\Request;
use Symfony\Component\HttpFoundation\Response;

class EnsureTenantAccess
{
    public function __construct(protected CurrentTenant $currentTenant) {}

    public function handle(Request $request, Closure $next): Response
    {

        $user = $request->user();

        if (! $user || ! $user->tenant_id) {
            return response()->json(['message' => __('errors.missing_tenant_context')], 403);
        }

        if (isset($user->is_active) && $user->is_active === false) {
            return response()->json(['message' => __('errors.account_deactivated')], 403);
        }

        // Access is decided on the current rows, never on relations cached on the model.
        // Every role and permission check later in this request reads these relations.
        $user->load(['tenant', 'clinicMembers.roles']);

        if (! $user->tenant || $user->tenant->status !== TenantStatus::ACTIVE) {
            if (! $this->suspendedReadAllowed($request, $user->tenant)) {
                if ($user->tenant instanceof Tenant) {
                    return response()->json([
                        'status' => 'error',
                        'message' => __('errors.tenant_inactive'),
                        'code' => 'tenant_suspended',
                    ], 403);
                }

                return response()->json(['message' => __('errors.tenant_inactive')], 403);
            }
        }

        if (method_exists($user, 'membershipForClinicId')) {
            $membership = $user->membershipForClinicId((string) $user->tenant_id);

            if ($membership && $membership->is_active === false) {
                return response()->json(['message' => __('errors.clinic_access_revoked')], 403);
            }
        }

        $this->currentTenant->set($user->tenant_id);

        return $next($request);
    }

    private function suspendedReadAllowed(Request $request, mixed $tenant): bool
    {
        if (! $tenant instanceof Tenant || $tenant->status === TenantStatus::ACTIVE) {
            return false;
        }

        if ($request->isMethod('GET') || $request->isMethod('HEAD')) {
            return true;
        }

        return $request->isMethod('POST') && $request->is('api/v1/auth/logout');
    }
}
