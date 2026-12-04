<?php

namespace App\Support;

final class ToothNumber
{
    public const PATTERN = '/^(?:[1-4][1-8]|[5-8][1-5])$/';

    public static function isValid(string $number): bool
    {
        return preg_match(self::PATTERN, $number) === 1;
    }

    public static function isPrimary(string $number): bool
    {
        return self::isValid($number) && $number[0] >= '5' && $number[0] <= '8';
    }
}
