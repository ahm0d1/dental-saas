<?php

namespace App\Support\Tenancy;

use Closure;

/**
 * Jobs, the scheduler, and webhooks have no authenticated user, so
 * EnsureTenantAccess never runs. BelongsToTenant throws if CurrentTenant
 * is empty. Call run() after the tenant is already known.
 *
 * How a caller learns the tenant:
 * - Public booking: the clinic slug, looked up without a tenant scope.
 * - WhatsApp webhooks: the WAHA session name on whatsapp_accounts. An unknown
 *   session is ignored. Do not guess a tenant.
 * - A clinic-wide job: load the tenant id with a query that removes the
 *   tenant global scope, then run() once per clinic. Do not query tenant
 *   models in the outer loop.
 *
 * run() restores the previous tenant afterwards, including "none".
 */
final class TenantContext
{
    /**
     * @template T
     *
     * @param  Closure(): T  $callback
     * @return T
     */
    public static function run(string $tenantId, Closure $callback): mixed
    {
        $current = app(CurrentTenant::class);
        $previous = $current->id();
        $current->set($tenantId);

        try {
            return $callback();
        } finally {
            if ($previous === null) {
                $current->clear();
            } else {
                $current->set($previous);
            }
        }
    }
}
