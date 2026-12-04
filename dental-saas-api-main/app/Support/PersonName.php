<?php

namespace App\Support;

/**
 * Name key used by patient matching and the same-person booking guard.
 * Arabic spellings that staff type interchangeably compare equal:
 * أ/إ/آ/ٱ and ا, ة and ه, ى and ي, ؤ and و, ئ and ي; tashkeel and tatweel are dropped.
 */
final class PersonName
{
    private const LETTERS = [
        'أ' => 'ا', 'إ' => 'ا', 'آ' => 'ا', 'ٱ' => 'ا',
        'ة' => 'ه',
        'ى' => 'ي',
        'ؤ' => 'و',
        'ئ' => 'ي',
    ];

    public static function normalize(string $name): string
    {
        // Tashkeel (U+064B..U+065F), superscript alef (U+0670) and tatweel (U+0640).
        $stripped = preg_replace('/[\x{064B}-\x{065F}\x{0670}\x{0640}]/u', '', $name) ?? $name;
        $letters = strtr($stripped, self::LETTERS);
        $collapsed = preg_replace('/\s+/u', ' ', trim($letters)) ?? trim($letters);

        return mb_strtolower($collapsed);
    }
}
