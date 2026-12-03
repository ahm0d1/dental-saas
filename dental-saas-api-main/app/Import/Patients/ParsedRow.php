<?php

declare(strict_types=1);

namespace App\Import\Patients;

final class ParsedRow
{
    /**
     * @param  list<RowIssue>  $issues
     */
    public function __construct(
        public readonly int $rowNumber,
        public readonly string $rawName,
        public readonly string $rawPhone,
        public readonly string $rawAddress,
        public readonly string $rawAge,
        public readonly ?string $fullName,
        public readonly ?string $phone,
        public readonly ?string $phoneE164,
        public readonly ?string $address,
        public readonly ?string $dateOfBirth,
        public readonly ?int $ageYears,
        public readonly string $rawGender,
        public readonly ?string $gender,
        public readonly array $issues,
        public readonly ?int $duplicateOfRow = null,
        public readonly bool $duplicateExisting = false,
    ) {}

    public function hasErrors(): bool
    {
        foreach ($this->issues as $issue) {
            if (! $issue->warning) {
                return true;
            }
        }

        return false;
    }

    public function status(): string
    {
        if ($this->hasErrors()) {
            return 'error';
        }

        if ($this->duplicateOfRow !== null || $this->duplicateExisting) {
            return 'duplicate';
        }

        return 'valid';
    }

    public function withDuplicate(?int $ofRow, bool $existing): self
    {
        return new self(
            $this->rowNumber,
            $this->rawName,
            $this->rawPhone,
            $this->rawAddress,
            $this->rawAge,
            $this->fullName,
            $this->phone,
            $this->phoneE164,
            $this->address,
            $this->dateOfBirth,
            $this->ageYears,
            $this->rawGender,
            $this->gender,
            $this->issues,
            $ofRow,
            $existing,
        );
    }
}
