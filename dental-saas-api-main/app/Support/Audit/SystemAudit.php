<?php

namespace App\Support\Audit;

/**
 * Scheduled work with no signed-in user (the treasury auto close) still belongs in the audit log.
 * Inside run(), audited models write their rows with user_id null, shown as "System".
 * Other console work (seeders, imports, factories) stays unaudited as before.
 */
final class SystemAudit
{
    private static bool $active = false;

    /**
     * @template T
     *
     * @param  callable(): T  $callback
     * @return T
     */
    public static function run(callable $callback): mixed
    {
        $previous = self::$active;
        self::$active = true;

        try {
            return $callback();
        } finally {
            self::$active = $previous;
        }
    }

    public static function active(): bool
    {
        return self::$active;
    }
}
