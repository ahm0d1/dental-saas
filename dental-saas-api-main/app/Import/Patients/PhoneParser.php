<?php

declare(strict_types=1);

namespace App\Import\Patients;

use App\Import\TextSanitizer;
use App\Support\Phone\EgyptMobile;

/**
 * Egyptian mobiles only, matching EgyptMobile and the 11-digit numbers already stored
 * on patients (010..., 011..., 012..., 015...). The phone column is not E.164;
 * phone_e164 is the normalized side column the model already keeps.
 */
final class PhoneParser
{
    public function __construct(private readonly string $region) {}

    public function parse(string $raw, bool $precisionLost = false): PhoneValue
    {
        if ($precisionLost) {
            return PhoneValue::error('phone_precision');
        }

        if ($this->region !== 'EG') {
            return PhoneValue::error('phone_region');
        }

        $value = TextSanitizer::foldDigits(TextSanitizer::stripInvisibles($raw));
        $value = str_replace("\u{00A0}", ' ', $value);
        $trimmed = trim($value);

        if ($trimmed === '') {
            return PhoneValue::error('phone_required');
        }

        if (TextSanitizer::isPlaceholder($trimmed)) {
            return PhoneValue::error('phone_placeholder');
        }

        if (preg_match('/\b(?:ext|extension|تحويلة)\b|\s+x\s*\d|\s*#\s*\d/iu', $trimmed) === 1) {
            return PhoneValue::error('phone_extension');
        }

        $parts = preg_split('/\s*(?:\/|,|;|\r?\n|\bor\b|أو)\s*/u', $trimmed) ?: [];
        $parts = array_values(array_filter(array_map(trim(...), $parts), static fn (string $part): bool => $part !== ''));
        $withDigits = array_values(array_filter($parts, static fn (string $part): bool => preg_match('/\d/u', $part) === 1));

        if (count($withDigits) > 1) {
            return PhoneValue::error('phone_multiple');
        }

        $single = $withDigits[0] ?? $trimmed;
        $single = $this->stripLabels($single);

        if (preg_match('/\p{L}/u', preg_replace('/[+\d\s().\-]+/u', '', $single) ?? '') === 1) {
            return PhoneValue::error('phone_letters');
        }

        $digits = preg_replace('/\D+/', '', $single) ?? '';

        if ($digits === '') {
            return PhoneValue::error('phone_invalid');
        }

        if (preg_match('/^0+$/', $digits) === 1) {
            return PhoneValue::error('phone_placeholder');
        }

        if (str_starts_with($digits, '00')) {
            $digits = substr($digits, 2);
        }

        $e164 = EgyptMobile::tryNormalize($digits);

        if ($e164 === null) {
            return PhoneValue::error('phone_invalid');
        }

        return PhoneValue::ok('0'.substr($e164, 3), $e164);
    }

    private function stripLabels(string $value): string
    {
        $previous = null;

        while ($previous !== $value) {
            $previous = $value;
            $value = preg_replace(
                '/^(?:tel|telephone|phone|mobile|cell|mob|رقم|هاتف|الهاتف|تليفون|التليفون|موبايل|الموبايل|جوال|رقم الجوال|رقم الموبايل|رقم الهاتف)\s*[:：]?\s*/iu',
                '',
                $value,
            ) ?? $value;
        }

        return trim($value);
    }
}
