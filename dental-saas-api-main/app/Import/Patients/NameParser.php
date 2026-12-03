<?php

declare(strict_types=1);

namespace App\Import\Patients;

use App\Import\TextSanitizer;

final class NameParser
{
    public function __construct(private readonly int $maxLength) {}

    public function parse(string $raw): FieldResult
    {
        if (trim($raw) === '') {
            return FieldResult::error('name_required');
        }

        if (TextSanitizer::startsWithFormula($raw)) {
            return FieldResult::error('name_formula');
        }

        if (TextSanitizer::containsHtml($raw)) {
            return FieldResult::error('name_html');
        }

        $value = TextSanitizer::cleanName($raw);

        if ($value === '') {
            return FieldResult::error('name_required');
        }

        if (TextSanitizer::isPlaceholder($value)) {
            return FieldResult::error('name_placeholder');
        }

        if (mb_strlen($value) > $this->maxLength) {
            return FieldResult::error('name_too_long');
        }

        if (preg_match('/\p{L}/u', $value) !== 1) {
            return FieldResult::error('name_invalid');
        }

        if (preg_match('/^[\p{L}\p{M}\x{200C}\x{200D} .\'’\-]+$/u', $value) !== 1) {
            return FieldResult::error('name_invalid');
        }

        return FieldResult::ok($value);
    }
}
