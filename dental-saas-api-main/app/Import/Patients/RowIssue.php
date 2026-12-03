<?php

declare(strict_types=1);

namespace App\Import\Patients;

final class RowIssue
{
    /**
     * @param  array<string, int|string>  $params
     */
    public function __construct(
        public readonly int $row,
        public readonly string $column,
        public readonly string $value,
        public readonly string $code,
        public readonly bool $warning = false,
        public readonly array $params = [],
    ) {}
}
