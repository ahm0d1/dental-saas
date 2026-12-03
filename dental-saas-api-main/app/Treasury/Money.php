<?php

namespace App\Treasury;

/**
 * Two-decimal money strings for treasury math (bcmath, no floats).
 */
final class Money
{
    public const ZERO = '0.00';

    public static function of(mixed $value): string
    {
        if ($value === null || $value === '') {
            return self::ZERO;
        }

        return bcadd((string) $value, '0', 2);
    }

    /**
     * @param  iterable<mixed>  $values
     */
    public static function sum(iterable $values): string
    {
        $total = self::ZERO;

        foreach ($values as $value) {
            $total = bcadd($total, self::of($value), 2);
        }

        return $total;
    }
}
