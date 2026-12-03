<?php

namespace App\Support\Validation;

final class MoneyAmountRules
{
    /**
     * Largest value a decimal(10,2) money column holds. Larger input would fail in Postgres with a 500.
     */
    public const MAX = '99999999.99';

    /**
     * Whole currency units (min 0). Stored as decimal in DB; API accepts integers only.
     *
     * @return list<string>
     */
    public static function wholeUnitBase(): array
    {
        return ['integer', 'min:0', 'max:99999999'];
    }

    /**
     * @return list<string>
     */
    public static function wholeUnit(bool $required = false): array
    {
        return $required
            ? array_merge(['required'], self::wholeUnitBase())
            : array_merge(['nullable'], self::wholeUnitBase());
    }

    /**
     * @return list<string>
     */
    public static function wholeUnitSometimes(): array
    {
        return array_merge(['sometimes'], self::wholeUnitBase());
    }

    /**
     * Up to two decimal places (min 0). Rejects 10.005 (stored rounding would differ from the
     * checked value) and exponent forms like 1e3 (bcmath cannot parse them).
     *
     * @return list<string>
     */
    public static function twoDecimalBase(): array
    {
        return ['numeric', 'decimal:0,2', 'min:0', 'max:'.self::MAX];
    }
}
