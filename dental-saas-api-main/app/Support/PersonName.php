<?php

namespace App\Support;

/**
 * Exact name key used by patient matching and the same-person booking guard.
 */
final class PersonName
{
    public static function normalize(string $name): string
    {
        $collapsed = preg_replace('/\s+/u', ' ', trim($name)) ?? trim($name);

        return mb_strtolower($collapsed);
    }
}
