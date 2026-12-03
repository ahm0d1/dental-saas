<?php

declare(strict_types=1);

namespace App\Import\Xlsx;

final class Workbook
{
    /**
     * @param  list<Worksheet>  $sheets
     */
    public function __construct(
        public readonly bool $date1904,
        public readonly array $sheets,
    ) {}
}
