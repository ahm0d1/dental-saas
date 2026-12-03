<?php

declare(strict_types=1);

namespace App\Import\Xlsx;

use App\Import\TextSanitizer;

final class Cell
{
    public function __construct(
        public readonly int $column,
        public readonly string $kind,
        public readonly string $raw,
        public readonly ?string $text = null,
        public readonly ?string $number = null,
        public readonly ?string $date = null,
        public readonly bool $dateFormatMistake = false,
        public readonly bool $precisionLost = false,
    ) {}

    public function isBlank(): bool
    {
        if ($this->kind === 'blank') {
            return true;
        }

        if ($this->kind !== 'string') {
            return false;
        }

        $text = TextSanitizer::stripInvisibles($this->text ?? '');
        $text = preg_replace('/\s+/u', '', $text) ?? '';

        return $text === '';
    }

    public function display(): string
    {
        if ($this->dateFormatMistake) {
            return $this->raw;
        }

        return match ($this->kind) {
            'string' => (string) $this->text,
            'number' => (string) $this->number,
            'date' => (string) $this->date,
            'formula' => $this->raw,
            'bool', 'error' => $this->raw,
            default => $this->raw,
        };
    }
}
