<?php

declare(strict_types=1);

namespace App\Import\Patients;

final class PhoneValue
{
    private function __construct(
        public readonly ?string $stored,
        public readonly ?string $e164,
        public readonly ?string $errorCode,
    ) {}

    public static function ok(string $stored, string $e164): self
    {
        return new self($stored, $e164, null);
    }

    public static function error(string $code): self
    {
        return new self(null, null, $code);
    }

    public function isEmpty(): bool
    {
        return $this->stored === null && $this->errorCode === null;
    }
}
