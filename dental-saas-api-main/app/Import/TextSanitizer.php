<?php

declare(strict_types=1);

namespace App\Import;

/**
 * Cleans untrusted cell text. Keeps ZWNJ (U+200C) and ZWJ (U+200D); real names need them.
 */
final class TextSanitizer
{
    public static function foldDigits(string $value): string
    {
        return strtr($value, [
            '٠' => '0', '١' => '1', '٢' => '2', '٣' => '3', '٤' => '4',
            '٥' => '5', '٦' => '6', '٧' => '7', '٨' => '8', '٩' => '9',
            '۰' => '0', '۱' => '1', '۲' => '2', '۳' => '3', '۴' => '4',
            '۵' => '5', '۶' => '6', '۷' => '7', '۸' => '8', '۹' => '9',
            '０' => '0', '１' => '1', '２' => '2', '３' => '3', '４' => '4',
            '５' => '5', '６' => '6', '７' => '7', '８' => '8', '９' => '9',
        ]);
    }

    public static function stripInvisibles(string $value): string
    {
        return preg_replace('/[\x{200B}\x{200E}\x{200F}\x{202A}-\x{202E}\x{2060}\x{2066}-\x{2069}\x{FEFF}]/u', '', $value) ?? $value;
    }

    public static function stripControls(string $value): string
    {
        return preg_replace('/[\x00-\x08\x0B\x0C\x0E-\x1F\x7F]/', '', $value) ?? $value;
    }

    public static function nfc(string $value): string
    {
        if (! class_exists(\Normalizer::class)) {
            return $value;
        }

        $normalized = \Normalizer::normalize($value, \Normalizer::FORM_C);

        return is_string($normalized) ? $normalized : $value;
    }

    public static function startsWithFormula(string $value): bool
    {
        $stripped = self::stripInvisibles($value);
        $stripped = preg_replace('/^[\x{00A0} ]+/u', '', $stripped) ?? $stripped;

        if ($stripped === '') {
            return false;
        }

        $first = mb_substr($stripped, 0, 1);

        return in_array($first, ['=', '+', '-', '@', "\t", "\r"], true);
    }

    public static function containsHtml(string $value): bool
    {
        return preg_match('/<\s*\/?\s*[a-zA-Z][^>\n]{0,200}>/', $value) === 1;
    }

    public static function isPlaceholder(string $value): bool
    {
        $folded = mb_strtolower(trim($value));

        return in_array($folded, [
            'n/a', 'na', 'null', 'undefined', 'none', 'nil', '-', '?', '.', 'tbd', 'unknown', '--', '—',
            'لا يوجد', 'غير معروف', 'بدون',
        ], true);
    }

    public static function cleanName(string $value): string
    {
        $value = self::stripInvisibles($value);
        $value = self::stripControls($value);
        $value = str_replace(["\r\n", "\r", "\n", "\t"], ' ', $value);
        $value = self::nfc($value);
        $value = preg_replace('/\s+/u', ' ', $value) ?? $value;

        return trim($value);
    }

    public static function cleanAddress(string $value): string
    {
        $value = self::stripInvisibles($value);
        $value = self::stripControls($value);
        $value = preg_replace('/\s*[\r\n]+\s*/u', ', ', $value) ?? $value;
        $value = self::nfc($value);
        $value = preg_replace('/[ \t]+/u', ' ', $value) ?? $value;
        $value = trim($value);
        $value = trim($value, ',');

        return trim($value);
    }

    public static function normalizeHeader(string $value): string
    {
        $value = self::cleanName($value);
        $value = str_replace(["\u{00A0}", '_'], ' ', $value);
        $value = preg_replace('/[^\p{L}\p{N}]+/u', ' ', $value) ?? $value;
        $value = preg_replace('/\s+/u', ' ', $value) ?? $value;

        return mb_strtolower(trim($value));
    }

    public static function excerpt(string $value, int $max = 120): string
    {
        $value = self::stripInvisibles($value);
        $value = self::stripControls($value);
        $value = str_replace(["\r", "\n", "\t"], ' ', $value);
        $value = preg_replace('/\s+/u', ' ', $value) ?? $value;
        $value = trim($value);

        if (mb_strlen($value) <= $max) {
            return $value;
        }

        return mb_substr($value, 0, $max).'…';
    }

    /**
     * Stops a value becoming a formula when an admin opens an export in Excel.
     */
    public static function neutralizeSpreadsheet(string $value): string
    {
        $value = str_replace(["\r", "\n"], ' ', $value);
        $probe = preg_replace('/^[\x{00A0} ]+/u', '', $value) ?? $value;

        if ($probe !== '' && in_array(mb_substr($probe, 0, 1), ['=', '+', '-', '@', "\t", "\r"], true)) {
            return "'".$value;
        }

        return $value;
    }
}
