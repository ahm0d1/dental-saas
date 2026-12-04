<?php

declare(strict_types=1);

namespace App\Import;

/**
 * Every import limit lives here. Keep the numbers in sync with config/patient_import.php.
 */
final class ImportLimits
{
    public function __construct(
        public readonly int $maxFileBytes = 5_242_880,
        public readonly int $minFileBytes = 128,
        public readonly int $maxRows = 5_000,
        public readonly int $maxColumns = 50,
        public readonly int $maxCellChars = 2_000,
        public readonly int $maxMergedRanges = 5_000,
        public readonly int $maxZipEntries = 500,
        public readonly int $maxEntryUncompressedBytes = 26_214_400,
        public readonly int $maxUncompressedBytes = 52_428_800,
        public readonly int $maxCompressionRatio = 100,
        public readonly int $parseTimeoutMs = 15_000,
        public readonly int $minAge = 0,
        public readonly int $maxAge = 120,
        public readonly string $dateOrder = 'DMY',
        public readonly string $phoneRegion = 'EG',
        public readonly int $headerScanRows = 10,
        public readonly int $previewRowCount = 50,
        public readonly int $maxReportedErrors = 200,
        public readonly int $insertChunkSize = 500,
        public readonly int $maxNameLength = 255,
        public readonly int $maxAddressLength = 255,
        public readonly int $maxFileNameLength = 200,
        public readonly int $displayFileNameLength = 120,
        public readonly int $multipartOverheadBytes = 65_536,
        public readonly int $maxMultipartParts = 4,
        public readonly int $jobTtlSeconds = 900,
        public readonly int $rateLimitAttempts = 10,
        public readonly int $rateLimitDecayMinutes = 10,
    ) {}

    public static function fromConfig(): self
    {
        $config = config('patient_import');

        return self::make(is_array($config) ? $config : []);
    }

    /**
     * @param  array<string, int|string>  $overrides
     */
    public static function make(array $overrides = []): self
    {
        $defaults = new self;
        $values = get_object_vars($defaults);

        foreach ($overrides as $key => $value) {
            if (! array_key_exists($key, $values)) {
                continue;
            }
            $values[$key] = $value;
        }

        $order = strtoupper((string) $values['dateOrder']);
        $values['dateOrder'] = $order === 'MDY' ? 'MDY' : 'DMY';
        $values['phoneRegion'] = strtoupper((string) $values['phoneRegion']);

        return new self(...$values);
    }
}
