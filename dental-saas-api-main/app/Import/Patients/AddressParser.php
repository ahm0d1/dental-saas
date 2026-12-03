<?php

declare(strict_types=1);

namespace App\Import\Patients;

use App\Import\TextSanitizer;

final class AddressParser
{
    public function __construct(private readonly int $maxLength) {}

    public function parse(string $raw): FieldResult
    {
        if (trim($raw) === '') {
            return FieldResult::error('address_required');
        }

        if (TextSanitizer::startsWithFormula($raw)) {
            return FieldResult::error('address_formula');
        }

        if (TextSanitizer::containsHtml($raw)) {
            return FieldResult::error('address_html');
        }

        $value = TextSanitizer::cleanAddress($raw);

        if ($value === '' || TextSanitizer::isPlaceholder($value)) {
            return FieldResult::error('address_required');
        }

        if (mb_strlen($value) > $this->maxLength) {
            return FieldResult::error('address_too_long');
        }

        return FieldResult::ok($value);
    }
}
