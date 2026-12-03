<?php

declare(strict_types=1);

namespace App\Import\Patients;

final class AgeValue
{
    private function __construct(
        public readonly ?string $dateOfBirth,
        public readonly ?int $years,
        public readonly ?string $errorCode,
        public readonly string $evidence = 'none',
    ) {}

    public static function empty(): self
    {
        return new self(null, null, null);
    }

    public static function years(int $years): self
    {
        return new self(null, $years, null);
    }

    public static function dob(string $iso): self
    {
        return new self($iso, null, null);
    }

    public static function error(string $code): self
    {
        return new self(null, null, $code);
    }

    public function isEmpty(): bool
    {
        return $this->dateOfBirth === null && $this->years === null && $this->errorCode === null;
    }
}
