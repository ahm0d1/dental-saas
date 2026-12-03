<?php

declare(strict_types=1);

namespace App\Import\Patients;

final class FieldResult
{
    private function __construct(
        public readonly bool $ok,
        public readonly ?string $value,
        public readonly ?string $errorCode,
    ) {}

    public static function ok(string $value): self
    {
        return new self(true, $value, null);
    }

    public static function error(string $code): self
    {
        return new self(false, null, $code);
    }
}
