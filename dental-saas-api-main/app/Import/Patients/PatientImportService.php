<?php

declare(strict_types=1);

namespace App\Import\Patients;

use App\Enums\AuditAction;
use App\Import\Deadline;
use App\Import\ImportFailure;
use App\Import\ImportLimits;
use App\Import\Xlsx\FileNameGuard;
use App\Import\Xlsx\XlsxReader;
use App\Import\Xlsx\XlsxWriter;
use App\Models\AuditLog;
use App\Models\Patient;
use App\Models\User;
use Illuminate\Database\QueryException;
use Illuminate\Http\Request;
use Illuminate\Http\UploadedFile;
use Illuminate\Support\Carbon;
use Illuminate\Support\Facades\Cache;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Log;
use Illuminate\Support\Str;

/**
 * Preview and import patient rows from an .xlsx upload.
 * The browser never sends the rows back: confirm reads the staged file again.
 */
final class PatientImportService
{
    public function __construct(
        private readonly PatientImportStore $store,
        private readonly PatientImportPresenter $presenter,
        private readonly XlsxReader $reader,
    ) {}

    public function message(ImportFailure $failure): string
    {
        return $this->presenter->message($failure);
    }

    public function template(): string
    {
        return XlsxWriter::workbook(
            'Users',
            [['Name', 'Phone', 'Address', 'Age', 'Gender']],
            false,
            'Instructions',
            [
                ['Patients import'],
                ['Use the Users sheet. This Instructions sheet is ignored.'],
                ['Columns: Name, Phone, Address, Age, Gender. Extra columns are ignored.'],
                ['Age can be years (22 or 22 years old) or a date of birth (2000-12-01 or 1/12/2000).'],
                ['Gender is Male or Female (ذكر or أنثى).'],
                ['Phone is one Egyptian mobile, for example 01012345678.'],
                ['استخدم ورقة Users. ورقة التعليمات هذه لا تُستورد.'],
                ['الأعمدة: الاسم، رقم الهاتف، العنوان، العمر، الجنس. الأعمدة الأخرى تُتجاهل.'],
                ['الجنس: ذكر أو أنثى.'],
            ],
        );
    }

    /**
     * @return array<string, mixed>
     */
    public function preview(Request $request, User $user): array
    {
        $limits = ImportLimits::fromConfig();
        $display = 'upload.xlsx';

        try {
            $upload = $this->uploadedFile($request, $limits);
            $checked = FileNameGuard::check($this->originalName($upload), $limits);
            $display = $checked['display'];

            if ($checked['ok'] !== true) {
                throw new ImportFailure($checked['code'] ?? 'not_xlsx', hostile: $checked['hostile']);
            }
            $bytes = $this->bytes($upload, $limits);
            $sha = hash('sha256', $bytes);
            $parsed = $this->parse($bytes, $limits, null);
            $parsed = $this->markExisting($parsed);
            $jobId = $this->store->put(
                (string) $user->id,
                (string) $user->tenant_id,
                $bytes,
                $display,
                $sha,
                $parsed->dateOrder,
            );
            $preview = $this->presenter->preview($jobId, $parsed, $limits);
            $preview['file'] = $display;
            $this->audit($user, $jobId, 'preview', $display, $sha, $preview['counts'], null, $parsed->sheetName);

            return $preview;
        } catch (ImportFailure $failure) {
            $this->logFailure($user, $display, $failure);
            $this->audit($user, (string) Str::uuid(), 'rejected', $display, null, null, $failure->errorCode, null);

            throw $failure;
        }
    }

    /**
     * @return array<string, mixed>
     */
    public function reinterpret(Request $request, User $user, string $jobId): array
    {
        $order = strtoupper((string) $request->input('date_order', ''));

        if (! in_array($order, ['DMY', 'MDY'], true)) {
            throw new ImportFailure('date_order_invalid');
        }

        $limits = ImportLimits::fromConfig();
        $stored = $this->store->read($jobId, (string) $user->id, (string) $user->tenant_id);
        $parsed = $this->parse($stored['bytes'], $limits, $order);
        $parsed = $this->markExisting($parsed);
        $this->store->rememberDateOrder($jobId, (string) $user->id, (string) $user->tenant_id, $parsed->dateOrder);
        $preview = $this->presenter->preview($jobId, $parsed, $limits);
        $preview['file'] = $stored['meta']['display_name'];

        return $preview;
    }

    /**
     * @return array<string, mixed>
     */
    public function confirm(User $user, string $jobId): array
    {
        $limits = ImportLimits::fromConfig();
        $lock = Cache::lock('patient-import:'.$user->tenant_id, 60);

        if (! $lock->get()) {
            throw new ImportFailure('import_busy', status: 409);
        }

        try {
            $stored = $this->store->read($jobId, (string) $user->id, (string) $user->tenant_id);
            $parsed = $this->parse($stored['bytes'], $limits, $stored['meta']['date_order']);
            $parsed = $this->markExisting($parsed);
            try {
                $inserted = $this->insertValidRows((string) $user->tenant_id, $parsed->importable(), $limits->insertChunkSize);
            } catch (QueryException $exception) {
                Log::warning('patient_import_failed', [
                    'sqlstate' => $exception->errorInfo[0] ?? null,
                    'user_id' => $user->id,
                ]);

                throw new ImportFailure('import_failed');
            }
            $result = $this->presenter->result($parsed, $inserted['created'], $inserted['skipped']);

            if ($result['error_report'] === true) {
                $this->store->saveReport(
                    $jobId,
                    (string) $user->id,
                    (string) $user->tenant_id,
                    $this->presenter->errorReport($parsed, $inserted['skipped']),
                );
            }

            $this->store->delete($jobId);
            $this->audit(
                $user,
                $jobId,
                'imported',
                $stored['meta']['display_name'],
                $stored['meta']['sha256'],
                [
                    'created' => $result['created'],
                    'skipped_duplicates' => $result['skipped_duplicates'],
                    'failed' => $result['failed'],
                ],
                null,
                $parsed->sheetName,
            );

            return $result;
        } finally {
            $lock->release();
        }
    }

    public function cancel(User $user, string $jobId): void
    {
        $this->store->read($jobId, (string) $user->id, (string) $user->tenant_id);
        $this->store->delete($jobId);
    }

    public function errorReport(User $user, string $jobId): string
    {
        return $this->store->readReport($jobId, (string) $user->id, (string) $user->tenant_id);
    }

    /**
     * @param  list<ParsedRow>  $rows
     * @return array{created: int, skipped: list<ParsedRow>}
     */
    public function insertValidRows(string $tenantId, array $rows, int $chunkSize = 500): array
    {
        $created = 0;
        $skipped = [];
        $now = now();

        DB::transaction(function () use ($rows, $tenantId, $chunkSize, $now, &$created, &$skipped): void {
            foreach (array_chunk($rows, max(1, $chunkSize)) as $chunk) {
                try {
                    DB::transaction(function () use ($chunk, $tenantId, $now): void {
                        DB::table('patients')->insert($this->payloads($chunk, $tenantId, $now));
                    });
                    $created += count($chunk);
                } catch (QueryException $exception) {
                    if (! $this->isUniqueViolation($exception)) {
                        throw $exception;
                    }

                    foreach ($chunk as $row) {
                        try {
                            DB::transaction(function () use ($row, $tenantId, $now): void {
                                DB::table('patients')->insert($this->payloads([$row], $tenantId, $now));
                            });
                            $created++;
                        } catch (QueryException $rowException) {
                            if (! $this->isUniqueViolation($rowException)) {
                                throw $rowException;
                            }

                            $skipped[] = $row;
                        }
                    }
                }
            }
        });

        return ['created' => $created, 'skipped' => $skipped];
    }

    private function uploadedFile(Request $request, ImportLimits $limits): UploadedFile
    {
        $declared = (int) $request->server('CONTENT_LENGTH', 0);

        if ($declared > $limits->maxFileBytes + $limits->multipartOverheadBytes) {
            throw new ImportFailure('too_large', params: ['max' => $limits->maxFileBytes]);
        }

        $files = $request->allFiles();

        if (count($files) !== 1 || ! $request->hasFile('file') || is_array($request->file('file'))) {
            throw new ImportFailure('one_file');
        }

        if ($request->except('file') !== []) {
            throw new ImportFailure('one_file');
        }

        $upload = $request->file('file');

        if (! $upload instanceof UploadedFile) {
            throw new ImportFailure('one_file');
        }

        if (! $upload->isValid()) {
            throw new ImportFailure($upload->getError() === UPLOAD_ERR_INI_SIZE ? 'too_large' : 'damaged');
        }

        return $upload;
    }

    /**
     * Symfony's getClientOriginalName() drops directory parts. The path form still
     * has slashes and ".." when a request sends them, and those must be rejected.
     */
    private function originalName(UploadedFile $upload): string
    {
        $path = $upload->getClientOriginalPath();

        return $path !== '' ? $path : (string) $upload->getClientOriginalName();
    }

    private function bytes(UploadedFile $upload, ImportLimits $limits): string
    {
        $size = $upload->getSize();

        if ($size === 0) {
            throw new ImportFailure('empty_file');
        }

        if ($size !== false && $size < $limits->minFileBytes) {
            throw new ImportFailure('file_too_small');
        }

        if ($size !== false && $size > $limits->maxFileBytes) {
            throw new ImportFailure('too_large', params: ['max' => $limits->maxFileBytes]);
        }

        $path = $upload->getRealPath();

        if ($path === false) {
            throw new ImportFailure('damaged');
        }

        $bytes = file_get_contents($path);

        if ($bytes === false) {
            throw new ImportFailure('damaged');
        }

        if ($bytes === '') {
            throw new ImportFailure('empty_file');
        }

        if (strlen($bytes) < $limits->minFileBytes) {
            throw new ImportFailure('file_too_small');
        }

        if (strlen($bytes) > $limits->maxFileBytes) {
            throw new ImportFailure('too_large', params: ['max' => $limits->maxFileBytes]);
        }

        if (str_starts_with($bytes, "\xD0\xCF\x11\xE0\xA1\xB1\x1A\xE1")) {
            throw new ImportFailure('encrypted_or_xls');
        }

        if (! str_starts_with($bytes, "PK\x03\x04")) {
            throw new ImportFailure('not_xlsx', hostile: true);
        }

        return $bytes;
    }

    private function parse(string $bytes, ImportLimits $limits, ?string $dateOrder): ParsedSheet
    {
        $workbook = $this->reader->read($bytes, $limits, new Deadline($limits->parseTimeoutMs));

        return (new PatientSheetParser($limits))->parse($workbook, $this->today(), $dateOrder);
    }

    private function today(): string
    {
        return Carbon::now((string) config('clinic.timezone', 'Africa/Cairo'))->toDateString();
    }

    private function markExisting(ParsedSheet $sheet): ParsedSheet
    {
        $phones = [];

        foreach ($sheet->rows as $row) {
            if ($row->status() === 'valid' && is_string($row->phone) && $row->phone !== '') {
                $phones[$row->phone] = true;
            }
        }

        if ($phones === []) {
            return $sheet;
        }

        $existing = [];

        foreach (array_chunk(array_keys($phones), 500) as $chunk) {
            foreach (Patient::query()->whereIn('phone', $chunk)->pluck('phone') as $phone) {
                $existing[(string) $phone] = true;
            }
        }

        if ($existing === []) {
            return $sheet;
        }

        $rows = [];

        foreach ($sheet->rows as $row) {
            $rows[] = $row->status() === 'valid' && isset($existing[(string) $row->phone])
                ? $row->withDuplicate(null, true)
                : $row;
        }

        return $sheet->withRows($rows);
    }

    /**
     * @param  list<ParsedRow>  $rows
     * @return list<array<string, mixed>>
     */
    private function payloads(array $rows, string $tenantId, Carbon $now): array
    {
        $payloads = [];

        foreach ($rows as $row) {
            $payloads[] = [
                'id' => (string) Str::uuid(),
                'tenant_id' => $tenantId,
                'full_name' => $row->fullName,
                'phone' => $row->phone,
                'phone_e164' => $row->phoneE164,
                'date_of_birth' => $row->dateOfBirth,
                'age_years' => $row->dateOfBirth === null ? $row->ageYears : null,
                'gender' => $row->gender,
                'address' => $row->address,
                'is_portal_placeholder' => false,
                'created_at' => $now,
                'updated_at' => $now,
            ];
        }

        return $payloads;
    }

    private function isUniqueViolation(QueryException $exception): bool
    {
        return ($exception->errorInfo[0] ?? null) === '23505';
    }

    /**
     * @param  array<string, int>|null  $counts
     */
    private function audit(
        User $user,
        string $id,
        string $outcome,
        string $file,
        ?string $sha256,
        ?array $counts,
        ?string $code,
        ?string $sheet,
    ): void {
        AuditLog::query()->create([
            'user_id' => $user->id,
            'action' => AuditAction::PATIENT_IMPORT,
            'auditable_type' => 'patient_import',
            'auditable_id' => $id,
            'new_values' => [
                'outcome' => $outcome,
                'code' => $code,
                'file' => $file,
                'sha256' => $sha256,
                'counts' => $counts,
                'sheet' => $sheet,
            ],
        ]);
    }

    private function logFailure(User $user, string $file, ImportFailure $failure): void
    {
        Log::warning('patient_import_rejected', [
            'code' => $failure->errorCode,
            'user_id' => $user->id,
            'file' => $file,
        ]);
    }
}
