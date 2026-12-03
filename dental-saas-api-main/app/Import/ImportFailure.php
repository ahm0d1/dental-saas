<?php

declare(strict_types=1);

namespace App\Import;

/**
 * A file or sheet the importer will not save.
 * The HTTP layer translates errorCode. getMessage() is the code, never a path or library name.
 */
final class ImportFailure extends \RuntimeException
{
    /**
     * @param  array<string, int|string>  $params
     */
    public function __construct(
        public readonly string $errorCode,
        public readonly bool $hostile = false,
        public readonly int $status = 422,
        public readonly array $params = [],
    ) {
        parent::__construct($errorCode);
    }
}
