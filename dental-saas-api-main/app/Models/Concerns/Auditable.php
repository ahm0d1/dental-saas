<?php

declare(strict_types=1);

namespace App\Models\Concerns;

use App\Models\AuditLog;
use App\Support\Audit\SystemAudit;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Support\Arr;
use Illuminate\Support\Facades\Auth;

/**
 * @phpstan-require-extends Model
 */
trait Auditable
{
    /**
     * Attributes that should never be written to the audit log
     * (secrets, tokens, or anything irrelevant to auditing).
     *
     * @var array<int, string>
     */
    protected static array $auditExcept = ['password', 'remember_token'];

    protected static function bootAuditable(): void
    {
        static::created(static function (Model $model): void {
            if (method_exists($model, 'recordAudit')) {
                $model->recordAudit('created', null, $model->getAttributes());
            }
        });

        static::updated(static function (Model $model): void {
            if (! method_exists($model, 'recordAudit')) {
                return;
            }

            $changes = $model->getChanges();

            // Timestamps (and any excluded attrs) shouldn't trigger/pollute the log.
            Arr::forget($changes, array_merge(['updated_at'], static::$auditExcept));

            if ($changes === []) {
                return;
            }

            $original = Arr::only($model->getOriginal(), array_keys($changes));

            $model->recordAudit('updated', $original, $changes);
        });

        static::deleted(static function (Model $model): void {
            if (method_exists($model, 'recordAudit')) {
                $model->recordAudit('deleted', $model->getAttributes(), null);
            }
        });
    }

    public function recordAudit(string $action, ?array $oldValues, ?array $newValues): void
    {
        // Inside SystemAudit::run() the system acted, whoever is signed in.
        $system = SystemAudit::active();
        $user = $system ? null : Auth::user();

        // No authenticated user => console action. Skip explicitly rather than
        // silently guessing at a "system" identity, unless it runs as a system action.
        if (! $user && ! $system) {
            return;
        }

        $tenantId = $this->tenant_id ?? $user?->tenant_id;
        if ($tenantId === null) {
            return;
        }

        $oldValues = $oldValues ? Arr::except($oldValues, static::$auditExcept) : $oldValues;
        $newValues = $newValues ? Arr::except($newValues, static::$auditExcept) : $newValues;

        AuditLog::query()->create([
            'tenant_id' => $tenantId,
            'user_id' => $user?->getAuthIdentifier(),
            'action' => $action,
            'auditable_type' => $this->getMorphClass(),
            'auditable_id' => $this->getKey(),
            'old_values' => $oldValues,
            'new_values' => $newValues,
        ]);
    }
}
