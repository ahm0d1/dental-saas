<?php

declare(strict_types=1);

namespace App\Import\Patients;

final class HeaderMatch
{
    /**
     * @param  array<int, string>  $fields  column index => name|phone|address|age|dob
     * @param  array<string, string>  $labels  field => original header text
     * @param  list<string>  $ignored
     * @param  list<string>  $duplicateFields
     */
    public function __construct(
        public readonly array $fields,
        public readonly array $labels,
        public readonly array $ignored,
        public readonly array $duplicateFields,
        public readonly int $score,
    ) {}
}
