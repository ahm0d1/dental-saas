<?php

namespace App\Services\Whatsapp;

use RuntimeException;
use Throwable;

class WahaException extends RuntimeException
{
    public function __construct(
        string $message,
        public readonly bool $temporary,
        public readonly bool $ambiguous,
        ?Throwable $previous = null,
    ) {
        parent::__construct($message, 0, $previous);
    }
}
