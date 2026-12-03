<?php

namespace App\Exceptions;

use Illuminate\Database\QueryException;

/**
 * Turns a Postgres constraint violation into field errors for a 422 response.
 * Any other database error returns null and stays a 500.
 */
final class DatabaseConstraintErrors
{
    private const UNIQUE_VIOLATION = '23505';

    private const EXCLUSION_VIOLATION = '23P01';

    /**
     * @return array<string, list<string>>|null
     */
    public static function from(QueryException $e): ?array
    {
        return match ($e->errorInfo[0] ?? null) {
            self::UNIQUE_VIOLATION => [self::duplicatedField($e) => [__('errors.duplicate_value')]],
            self::EXCLUSION_VIOLATION => ['doctor_id' => [__('errors.doctor_slot_taken')]],
            default => null,
        };
    }

    /**
     * Postgres names the key in its detail line: "Key (tenant_id, phone)=(...) already exists."
     * The last column is the one the user typed.
     */
    private static function duplicatedField(QueryException $e): string
    {
        $detail = (string) ($e->errorInfo[2] ?? $e->getMessage());

        if (preg_match('/Key \(([^)]+)\)=/', $detail, $matches) !== 1) {
            return 'record';
        }

        $columns = array_map('trim', explode(',', $matches[1]));
        $field = (string) end($columns);

        return preg_match('/^[a-z_]+$/', $field) === 1 ? $field : 'record';
    }
}
