<?php

declare(strict_types=1);

namespace App\Import\Xlsx;

final class Worksheet
{
    /**
     * @param  list<array{row: int, cells: list<Cell>}>  $rows
     * @param  list<array{0: int, 1: int, 2: int, 3: int}>  $merges  c1, r1, c2, r2
     */
    public function __construct(
        public readonly string $name,
        public readonly bool $visible,
        public readonly array $rows,
        public readonly array $merges,
        public readonly int $blankRows,
    ) {}
}
