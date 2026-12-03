<?php

declare(strict_types=1);

namespace App\Import\Patients;

final class ParsedSheet
{
    /**
     * @param  list<ParsedRow>  $rows
     * @param  list<string>  $warnings
     */
    public function __construct(
        public readonly string $sheetName,
        public readonly string $dateOrder,
        public readonly bool $dateOrderAssumed,
        public readonly array $rows,
        public readonly array $warnings,
        public readonly int $blankRows,
    ) {}

    /**
     * @param  list<ParsedRow>  $rows
     */
    public function withRows(array $rows): self
    {
        return new self($this->sheetName, $this->dateOrder, $this->dateOrderAssumed, $rows, $this->warnings, $this->blankRows);
    }

    public function ageWithoutDobCount(): int
    {
        $count = 0;

        foreach ($this->importable() as $row) {
            if ($row->dateOfBirth === null && $row->ageYears !== null) {
                $count++;
            }
        }

        return $count;
    }

    /**
     * @return list<ParsedRow>
     */
    public function importable(): array
    {
        return array_values(array_filter(
            $this->rows,
            static fn (ParsedRow $row): bool => $row->status() === 'valid',
        ));
    }
}
