<?php

namespace App\Support;

use Illuminate\Support\Facades\Schema;

/**
 * Remembers whether a column exists for this process.
 * A deploy can load this code a moment before migrate adds the column.
 */
final class SchemaColumns
{
    /** @var array<string, bool> */
    private static array $cache = [];

    public static function has(string $table, string $column): bool
    {
        $key = $table.'.'.$column;

        return self::$cache[$key] ??= Schema::hasColumn($table, $column);
    }
}
