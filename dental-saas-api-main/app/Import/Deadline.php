<?php

declare(strict_types=1);

namespace App\Import;

/**
 * Stops a parse that runs longer than the configured limit.
 * Tests pass $elapsedMs so they do not wait on the clock.
 */
final class Deadline
{
    private readonly int $startedNs;

    public function __construct(
        private readonly int $timeoutMs,
        private readonly ?\Closure $elapsedMs = null,
    ) {
        $this->startedNs = hrtime(true);
    }

    public function check(): void
    {
        $elapsed = $this->elapsedMs !== null
            ? (int) ($this->elapsedMs)()
            : (int) ((hrtime(true) - $this->startedNs) / 1_000_000);

        if ($elapsed > $this->timeoutMs) {
            throw new ImportFailure('timeout');
        }
    }
}
