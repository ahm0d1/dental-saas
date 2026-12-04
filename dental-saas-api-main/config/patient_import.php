<?php

/*
| Patient Excel import limits.
|
| The application rejects an import larger than maxFileBytes (default 5 MB)
| while it is being checked. Do not lower PHP post_max_size or upload_max_filesize,
| or nginx client_max_body_size, to 5 MB: x-ray uploads are allowed up to 10 MB
| and need those limits to stay at 12 MB or more. This endpoint enforces its own
| smaller cap in addition to those server limits.
|
| PATIENT_IMPORT_DATE_ORDER is DMY or MDY. Ambiguous numeric dates (12/1/2000)
| use this order and the preview says so. A file that proves the order (13/1 or 1/13)
| ignores the switch. PATIENT_IMPORT_PHONE_REGION is EG; numbers are stored as the
| 11-digit clinic form (010...) plus phone_e164.
*/

return [
    'maxFileBytes' => (int) env('PATIENT_IMPORT_MAX_FILE_BYTES', 5_242_880),
    'minFileBytes' => (int) env('PATIENT_IMPORT_MIN_FILE_BYTES', 128),
    'maxRows' => (int) env('PATIENT_IMPORT_MAX_ROWS', 5_000),
    'maxColumns' => (int) env('PATIENT_IMPORT_MAX_COLUMNS', 50),
    'maxCellChars' => (int) env('PATIENT_IMPORT_MAX_CELL_CHARS', 2_000),
    'maxMergedRanges' => 5_000,
    'maxZipEntries' => (int) env('PATIENT_IMPORT_MAX_ZIP_ENTRIES', 500),
    'maxEntryUncompressedBytes' => (int) env('PATIENT_IMPORT_MAX_ENTRY_BYTES', 26_214_400),
    'maxUncompressedBytes' => (int) env('PATIENT_IMPORT_MAX_UNCOMPRESSED_BYTES', 52_428_800),
    'maxCompressionRatio' => (int) env('PATIENT_IMPORT_MAX_COMPRESSION_RATIO', 100),
    'parseTimeoutMs' => (int) env('PATIENT_IMPORT_PARSE_TIMEOUT_MS', 15_000),
    'minAge' => (int) env('PATIENT_IMPORT_MIN_AGE', 0),
    'maxAge' => (int) env('PATIENT_IMPORT_MAX_AGE', 120),
    'dateOrder' => env('PATIENT_IMPORT_DATE_ORDER', 'DMY'),
    'phoneRegion' => env('PATIENT_IMPORT_PHONE_REGION', 'EG'),
    'headerScanRows' => 10,
    'previewRowCount' => 50,
    'maxReportedErrors' => 200,
    'insertChunkSize' => 500,
    'maxNameLength' => 255,
    'maxAddressLength' => 255,
    'maxFileNameLength' => 200,
    'displayFileNameLength' => 120,
    'multipartOverheadBytes' => 65_536,
    'maxMultipartParts' => 4,
    'jobTtlSeconds' => (int) env('PATIENT_IMPORT_JOB_TTL_SECONDS', 900),
    'rateLimitAttempts' => (int) env('PATIENT_IMPORT_RATE_ATTEMPTS', 10),
    'rateLimitDecayMinutes' => (int) env('PATIENT_IMPORT_RATE_DECAY_MINUTES', 10),
];
