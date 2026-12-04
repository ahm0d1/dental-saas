<?php

declare(strict_types=1);

namespace App\Import\Patients;

use App\Import\ImportFailure;
use App\Import\ImportLimits;
use App\Import\Xlsx\XlsxWriter;

/**
 * Turns parser results into the preview and the downloadable error sheet.
 * Values stay plain text. Translations never include a stack trace or a filesystem path.
 */
final class PatientImportPresenter
{
    public function message(ImportFailure $failure): string
    {
        $key = $failure->hostile ? 'not_xlsx' : $failure->errorCode;
        $message = __('patient_import.'.$key, $failure->params);

        if ($message === 'patient_import.'.$key) {
            return __('patient_import.not_xlsx');
        }

        return $message;
    }

    /**
     * @return array<string, mixed>
     */
    public function preview(string $jobId, ParsedSheet $sheet, ImportLimits $limits): array
    {
        $counts = $this->counts($sheet);
        $errors = $this->errorRows($sheet, $limits->maxReportedErrors);

        return [
            'job_id' => $jobId,
            'sheet' => $sheet->sheetName,
            'sheet_message' => __('patient_import.sheet', ['name' => $sheet->sheetName]),
            'date_order' => $sheet->dateOrder,
            'date_order_assumed' => $sheet->dateOrderAssumed,
            'counts' => $counts,
            'warnings' => $this->warnings($sheet),
            'groups' => $this->groups($sheet),
            'preview' => array_map($this->previewRow(...), array_slice($sheet->rows, 0, $limits->previewRowCount)),
            'errors' => $errors,
            'error_total' => $this->errorCount($sheet),
            'age_without_dob' => $sheet->ageWithoutDobCount(),
        ];
    }

    /**
     * @param  list<ParsedRow>  $skipped
     * @return array<string, mixed>
     */
    public function result(ParsedSheet $sheet, int $created, array $skipped): array
    {
        $ageOnly = 0;

        foreach ($sheet->importable() as $row) {
            if ($row->dateOfBirth === null && $row->ageYears !== null) {
                $ageOnly++;
            }
        }

        $failed = 0;
        $duplicates = count($skipped);

        foreach ($sheet->rows as $row) {
            if ($row->status() === 'error') {
                $failed++;
            }

            if ($row->status() === 'duplicate') {
                $duplicates++;
            }
        }

        return [
            'created' => $created,
            'skipped_duplicates' => $duplicates,
            'failed' => $failed,
            'sheet' => $sheet->sheetName,
            'age_without_dob' => $ageOnly,
            'age_notice' => $ageOnly > 0 ? __('patient_import.age_stale', ['count' => $ageOnly]) : null,
            'error_report' => $failed + $duplicates > 0,
        ];
    }

    /**
     * @param  list<ParsedRow>  $skipped
     */
    public function errorReport(ParsedSheet $sheet, array $skipped): string
    {
        $rows = [[
            'Row',
            'Column',
            'Value',
            'Problem',
            'How to fix',
        ]];

        foreach ($sheet->rows as $row) {
            foreach ($row->issues as $issue) {
                if ($issue->warning) {
                    continue;
                }

                $rows[] = [
                    (string) $issue->row,
                    $issue->column,
                    $issue->value,
                    $this->rowMessage($issue->code, ['row' => $issue->row]),
                    $this->fixMessage($issue->code),
                ];
            }

            if ($row->status() !== 'duplicate') {
                continue;
            }

            $code = $row->duplicateExisting ? 'duplicate_existing' : 'duplicate_in_file';
            $rows[] = [
                (string) $row->rowNumber,
                'Phone',
                $row->rawPhone,
                $this->rowMessage($code, ['row' => (string) ($row->duplicateOfRow ?? '')]),
                $this->fixMessage($code),
            ];
        }

        foreach ($skipped as $row) {
            $rows[] = [
                (string) $row->rowNumber,
                'Phone',
                $row->rawPhone,
                $this->rowMessage('duplicate_existing', []),
                $this->fixMessage('duplicate_existing'),
            ];
        }

        return XlsxWriter::workbook('Errors', $rows, true);
    }

    /**
     * @return array{valid: int, errors: int, duplicates: int, blank: int, total_rows: int}
     */
    private function counts(ParsedSheet $sheet): array
    {
        $valid = 0;
        $errors = 0;
        $duplicates = 0;

        foreach ($sheet->rows as $row) {
            match ($row->status()) {
                'valid' => $valid++,
                'duplicate' => $duplicates++,
                default => $errors++,
            };
        }

        return [
            'valid' => $valid,
            'errors' => $errors,
            'duplicates' => $duplicates,
            'blank' => $sheet->blankRows,
            'total_rows' => count($sheet->rows),
        ];
    }

    /**
     * @return list<string>
     */
    private function warnings(ParsedSheet $sheet): array
    {
        $warnings = [];
        $shared = $this->sharedPhoneCount($sheet);

        if ($shared > 0) {
            $warnings[] = __('patient_import.phone_shared', ['count' => $shared]);
        }

        foreach ($sheet->warnings as $warning) {
            if (str_starts_with($warning, 'ignored_columns:')) {
                $warnings[] = __('patient_import.ignored_columns', ['names' => substr($warning, strlen('ignored_columns:'))]);

                continue;
            }

            $translated = __('patient_import.'.$warning);
            $warnings[] = $translated === 'patient_import.'.$warning ? $warning : $translated;
        }

        return $warnings;
    }

    /**
     * @return list<array{code: string, count: int, label: string}>
     */
    private function groups(ParsedSheet $sheet): array
    {
        $counts = [];

        foreach ($sheet->rows as $row) {
            if ($row->status() === 'duplicate') {
                $code = $row->duplicateExisting ? 'duplicate_existing' : 'duplicate_in_file';
                $counts[$code] = ($counts[$code] ?? 0) + 1;
            }

            foreach ($row->issues as $issue) {
                if ($issue->warning) {
                    continue;
                }

                $counts[$issue->code] = ($counts[$issue->code] ?? 0) + 1;
            }
        }

        $groups = [];

        foreach ($counts as $code => $count) {
            $label = __('patient_import.groups.'.$code, ['count' => $count]);

            if ($label === 'patient_import.groups.'.$code) {
                $label = $count.' '.$code;
            }

            $groups[] = ['code' => $code, 'count' => $count, 'label' => $label];
        }

        return $groups;
    }

    /**
     * @return list<array<string, mixed>>
     */
    private function errorRows(ParsedSheet $sheet, int $limit): array
    {
        $rows = [];

        foreach ($sheet->rows as $row) {
            foreach ($row->issues as $issue) {
                if ($issue->warning) {
                    continue;
                }

                $rows[] = [
                    'row' => $issue->row,
                    'column' => $issue->column,
                    'value' => $issue->value,
                    'code' => $issue->code,
                    'message' => $this->rowMessage($issue->code, ['row' => $issue->row]),
                    'fix' => $this->fixMessage($issue->code),
                ];

                if (count($rows) >= $limit) {
                    return $rows;
                }
            }
        }

        return $rows;
    }

    private function sharedPhoneCount(ParsedSheet $sheet): int
    {
        $count = 0;

        foreach ($sheet->importable() as $row) {
            foreach ($row->issues as $issue) {
                if (in_array($issue->code, ['phone_shared_in_file', 'phone_shared_existing'], true)) {
                    $count++;

                    break;
                }
            }
        }

        return $count;
    }

    private function errorCount(ParsedSheet $sheet): int
    {
        $count = 0;

        foreach ($sheet->rows as $row) {
            foreach ($row->issues as $issue) {
                if (! $issue->warning) {
                    $count++;
                }
            }
        }

        return $count;
    }

    /**
     * @return array<string, mixed>
     */
    private function previewRow(ParsedRow $row): array
    {
        $issues = [];

        foreach ($row->issues as $issue) {
            $issues[] = [
                'column' => $issue->column,
                'code' => $issue->code,
                'warning' => $issue->warning,
                'message' => $this->rowMessage($issue->code, [...$issue->params, 'row' => $issue->row]),
                'fix' => $this->fixMessage($issue->code),
            ];
        }

        if ($row->status() === 'duplicate') {
            $code = $row->duplicateExisting ? 'duplicate_existing' : 'duplicate_in_file';
            $issues[] = [
                'column' => 'Phone',
                'code' => $code,
                'warning' => false,
                'message' => $this->rowMessage($code, ['row' => (string) ($row->duplicateOfRow ?? '')]),
                'fix' => $this->fixMessage($code),
            ];
        }

        return [
            'row' => $row->rowNumber,
            'status' => $row->status(),
            'name' => $row->fullName ?? $row->rawName,
            'phone' => $row->phone ?? $row->rawPhone,
            'address' => $row->address ?? $row->rawAddress,
            'age' => $row->dateOfBirth ?? ($row->ageYears !== null ? (string) $row->ageYears : $row->rawAge),
            'gender' => $row->gender ?? $row->rawGender,
            'issues' => $issues,
        ];
    }

    /**
     * @param  array<string, int|string>  $params
     */
    private function rowMessage(string $code, array $params): string
    {
        $message = __('patient_import.row.'.$code, $params);

        return $message === 'patient_import.row.'.$code ? $code : $message;
    }

    private function fixMessage(string $code): string
    {
        $message = __('patient_import.fix.'.$code);

        return $message === 'patient_import.fix.'.$code ? '' : $message;
    }
}
