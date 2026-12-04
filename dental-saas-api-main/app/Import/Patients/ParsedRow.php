<?php

declare(strict_types=1);

namespace App\Import\Patients;

use App\Support\PersonName;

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

    /**
     * The key that decides a duplicate: the same mobile and the same name.
     * Family members often share one mobile, so the phone alone is not a person.
     */
    public function personKey(): ?string
    {
        $phone = $this->phoneKey();

        if ($phone === null || $this->fullName === null) {
            return null;
        }

        return $phone.'|'.PersonName::normalize($this->fullName);
    }

    public function phoneKey(): ?string
    {
        $phone = $this->phoneE164 ?? $this->phone;

        return $phone === null || $phone === '' ? null : $phone;
    }

    /**
     * @param  list<string>  $replacing  codes of earlier issues the new one supersedes
     */
    public function withWarning(RowIssue $issue, array $replacing = []): self
    {
        $issues = array_values(array_filter(
            $this->issues,
            static fn (RowIssue $kept): bool => ! in_array($kept->code, $replacing, true),
        ));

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
            [...$issues, $issue],
            $this->duplicateOfRow,
            $this->duplicateExisting,
        );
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
