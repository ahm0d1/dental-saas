<?php

namespace App\Support\Phone;

/**
 * Egypt mobile numbers only. Anything else stays un-normalized.
 * The original phone string is left as the staff member typed it.
 */
final class EgyptMobile
{
    public static function tryNormalize(?string $phone): ?string
    {
        if ($phone === null) {
            return null;
        }

        $phone = strtr($phone, [
            '٠' => '0', '١' => '1', '٢' => '2', '٣' => '3', '٤' => '4',
            '٥' => '5', '٦' => '6', '٧' => '7', '٨' => '8', '٩' => '9',
            '۰' => '0', '۱' => '1', '۲' => '2', '۳' => '3', '۴' => '4',
            '۵' => '5', '۶' => '6', '۷' => '7', '۸' => '8', '۹' => '9',
        ]);
        $digits = preg_replace('/\D+/', '', $phone);
        if (! is_string($digits) || $digits === '') {
            return null;
        }

        $national = match (true) {
            str_starts_with($digits, '20') && strlen($digits) === 12 => substr($digits, 2),
            str_starts_with($digits, '0') && strlen($digits) === 11 => substr($digits, 1),
            strlen($digits) === 10 => $digits,
            default => null,
        };

        if ($national === null || preg_match('/^1[0125]\d{8}$/', $national) !== 1) {
            return null;
        }

        return '+20'.$national;
    }
}
