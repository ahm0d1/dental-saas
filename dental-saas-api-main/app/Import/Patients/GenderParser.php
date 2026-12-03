<?php

declare(strict_types=1);

namespace App\Import\Patients;

use App\Import\TextSanitizer;

/**
 * Maps a gender cell onto the same male|female values the patient form stores.
 */
final class GenderParser
{
    public function parse(string $raw): FieldResult
    {
        if (trim($raw) === '') {
            return FieldResult::error('gender_required');
        }

        if (TextSanitizer::startsWithFormula($raw)) {
            return FieldResult::error('gender_formula');
        }

        if (TextSanitizer::containsHtml($raw)) {
            return FieldResult::error('gender_html');
        }

        $cleaned = TextSanitizer::cleanName($raw);

        if ($cleaned === '' || TextSanitizer::isPlaceholder($cleaned)) {
            return FieldResult::error('gender_placeholder');
        }

        $value = TextSanitizer::normalizeHeader($cleaned);

        if ($value === '') {
            return FieldResult::error('gender_placeholder');
        }

        if (in_array($value, ['male', 'm', 'man', 'ذكر', 'رجل'], true)) {
            return FieldResult::ok('male');
        }

        if (in_array($value, ['female', 'f', 'woman', 'انثى', 'أنثى', 'انثي', 'أنثي', 'امراه', 'امرأة'], true)) {
            return FieldResult::ok('female');
        }

        return FieldResult::error('gender_invalid');
    }
}
