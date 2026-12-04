<?php

namespace Tests\Feature\Patients;

use App\Enums\AuditAction;
use App\Enums\UserRole;
use App\Import\Deadline;
use App\Import\ImportLimits;
use App\Import\Patients\ParsedRow;
use App\Import\Patients\PatientImportService;
use App\Import\Xlsx\InMemoryZip;
use App\Import\Xlsx\StoredZip;
use App\Import\Xlsx\XlsxReader;
use App\Models\AuditLog;
use App\Models\ClinicRolePermission;
use App\Models\Patient;
use App\Support\Tenancy\CurrentTenant;
use Illuminate\Database\QueryException;
use Illuminate\Http\UploadedFile;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Schema;
use Illuminate\Testing\TestResponse;
use Tests\Support\RawZip;
use Tests\Support\XlsxFactory;
use Tests\TestCase;

class PatientImportTest extends TestCase
{
    protected function setUp(): void
    {
        parent::setUp();
        config([
            'patient_import.rateLimitAttempts' => 100,
            'patient_import.rateLimitDecayMinutes' => 10,
        ]);
    }

    public function test_template_is_a_real_xlsx_with_an_ignored_instructions_sheet(): void
    {
        $this->actingAsTenantUser();
        $response = $this->get('/api/v1/patients/import/template');

        $response->assertOk();
        $response->assertHeader('X-Content-Type-Options', 'nosniff');
        $this->assertStringStartsWith('PK', $response->getContent());

        $workbook = (new XlsxReader)->read($response->getContent(), ImportLimits::make(), new Deadline(5000));
        $names = array_map(static fn ($sheet) => $sheet->name, $workbook->sheets);

        $this->assertSame(['Users', 'Instructions'], $names);
        $this->assertSame('Name', $workbook->sheets[0]->rows[0]['cells'][0]->text);
    }

    public function test_valid_file_previews_and_imports_without_inventing_a_date_of_birth(): void
    {
        $user = $this->actingAsTenantUser();
        $bytes = XlsxFactory::make([
            ['Clinic export'],
            [],
            ['Name', 'Phone', 'Address', 'Age', 'Gender', 'role', '__proto__', 'is_admin'],
            ['محمد علي', '01012345678', '12 Nile St', '22 years old', 'Male', 'admin', 'yes', 'true'],
            [' ', ' ', ' ', ' ', ' '],
            ['Sara Ahmed', '01098765432', "Line 1\nLine 2", '2000-12-01', 'Female', 'admin', 'x', 'y'],
            ['=1+1', '01112345678', 'Cairo', '22', 'Male', 'x', 'y', 'z'],
            ['<script>alert(1)</script>', '01212345678', 'Cairo', '22', 'Female', 'x', 'y', 'z'],
            ['Nour Adel', '01512345678', '\'; DROP TABLE users;--', '22', 'أنثى', 'x', 'y', 'z'],
        ], [
            'sheet' => 'Users',
            'extra_sheets' => ['Instructions' => [['Ignore me']]],
            'dimension' => 'A1:XFD1048576',
            'deflate' => true,
            'extra_parts' => ['xl/printerSettings/printerSettings1.bin' => 'PRINTER'],
        ]);

        $preview = $this->upload($bytes, 'patients.2024.xlsx', 'text/plain');
        $preview->assertOk();
        $preview->assertJsonPath('data.sheet', 'Users');
        $preview->assertJsonPath('data.counts.valid', 3);
        $preview->assertJsonPath('data.counts.errors', 2);
        $preview->assertJsonPath('data.age_without_dob', 2);
        $this->assertNotEmpty($preview->json('data.warnings'));
        $this->assertSame(0, Patient::query()->count());

        $job = $preview->json('data.job_id');
        $ignoredBody = [
            'rows' => [['full_name' => 'Hacker', 'phone' => '01000000000', 'is_admin' => true]],
        ];
        $confirm = $this->postJson('/api/v1/patients/import/'.$job.'/confirm', $ignoredBody, ['Idempotency-Key' => 'import-key-01']);

        $confirm->assertOk();
        $confirm->assertJsonPath('data.created', 3);
        $confirm->assertJsonPath('data.failed', 2);
        $this->assertNotNull($confirm->json('data.age_notice'));

        $this->assertSame(3, Patient::query()->count());
        $this->assertNull(Patient::query()->where('full_name', 'محمد علي')->firstOrFail()->date_of_birth);
        $this->assertSame(22, Patient::query()->where('full_name', 'محمد علي')->firstOrFail()->age_years);
        $this->assertSame('01012345678', Patient::query()->where('full_name', 'محمد علي')->firstOrFail()->phone);
        $this->assertSame('+201012345678', Patient::query()->where('full_name', 'محمد علي')->firstOrFail()->phone_e164);
        $this->assertSame('2000-12-01', Patient::query()->where('full_name', 'Sara Ahmed')->firstOrFail()->date_of_birth?->format('Y-m-d'));
        $this->assertNull(Patient::query()->where('full_name', 'Sara Ahmed')->firstOrFail()->age_years);
        $this->assertSame('Line 1, Line 2', Patient::query()->where('full_name', 'Sara Ahmed')->firstOrFail()->address);
        $this->assertSame('\'; DROP TABLE users;--', Patient::query()->where('full_name', 'Nour Adel')->firstOrFail()->address);
        $this->assertSame('male', Patient::query()->where('full_name', 'محمد علي')->firstOrFail()->gender);
        $this->assertSame('female', Patient::query()->where('full_name', 'Sara Ahmed')->firstOrFail()->gender);
        $this->assertSame('female', Patient::query()->where('full_name', 'Nour Adel')->firstOrFail()->gender);
        $this->assertTrue(Schema::hasTable('users'));
        $this->assertNull(Patient::query()->where('full_name', 'Hacker')->first());

        $audit = AuditLog::query()->where('action', AuditAction::PATIENT_IMPORT)->where('user_id', $user->id)->get()
            ->first(fn (AuditLog $log): bool => ($log->new_values['outcome'] ?? null) === 'imported');
        $this->assertNotNull($audit);
        $encoded = json_encode($audit->new_values, JSON_UNESCAPED_UNICODE);
        $this->assertIsString($encoded);
        $this->assertStringNotContainsString('محمد علي', $encoded);
        $this->assertStringNotContainsString('01012345678', $encoded);
        $this->assertSame('patients.2024.xlsx', $audit->new_values['file']);
        $this->assertSame(64, strlen((string) $audit->new_values['sha256']));

        $this->postJson('/api/v1/patients/import/'.$job.'/confirm', $ignoredBody, ['Idempotency-Key' => 'import-key-01'])
            ->assertOk()
            ->assertHeader('Idempotent-Replayed', 'true');
        $this->postJson('/api/v1/patients/import/'.$job.'/confirm')->assertNotFound();
        $this->assertSame(3, Patient::query()->count());
    }

    public function test_ambiguous_dates_can_be_reread_and_existing_patients_are_skipped(): void
    {
        $this->actingAsTenantUser();
        Patient::factory()->create([
            'tenant_id' => app(CurrentTenant::class)->id(),
            'full_name' => 'Already Here',
            'phone' => '01012345678',
            'gender' => 'female',
            'address' => 'Old',
        ]);

        $bytes = XlsxFactory::make([
            ['Name', 'Phone', 'Address', 'Age', 'Gender'],
            ['Already Here', '01012345678', 'Cairo', '12/1/2000', 'Female'],
            ['Already  here', '01012345678', 'Giza', '22', 'Female'],
            ['Hala Nabil', '01112345678', 'Alex', '12/1/2000', 'F'],
        ]);

        $preview = $this->upload($bytes);
        $preview->assertOk();
        $preview->assertJsonPath('data.date_order', 'DMY');
        $preview->assertJsonPath('data.date_order_assumed', true);
        $preview->assertJsonPath('data.counts.duplicates', 2);
        $preview->assertJsonPath('data.counts.valid', 1);
        $preview->assertJsonPath('data.preview.2.age', '2000-01-12');

        $job = $preview->json('data.job_id');
        $reread = $this->postJson('/api/v1/patients/import/'.$job.'/preview', ['date_order' => 'MDY']);
        $reread->assertOk();
        $reread->assertJsonPath('data.date_order', 'MDY');
        $reread->assertJsonPath('data.preview.2.age', '2000-12-01');

        $this->postJson('/api/v1/patients/import/'.$job.'/confirm')->assertOk()->assertJsonPath('data.created', 1);
        $this->assertSame('2000-12-01', Patient::query()->where('full_name', 'Hala Nabil')->firstOrFail()->date_of_birth?->format('Y-m-d'));
        $this->assertSame(1, Patient::query()->where('phone', '01012345678')->count());
    }

    public function test_family_members_sharing_a_mobile_are_imported_and_the_same_person_is_skipped(): void
    {
        $this->actingAsTenantUser();
        $existing = Patient::factory()->create([
            'tenant_id' => app(CurrentTenant::class)->id(),
            'full_name' => 'فاطمة أحمد',
            'phone' => '1012345678',
            'gender' => 'female',
            'address' => 'Old',
        ]);
        // A patient saved before phone_e164 existed: only the phone, typed without the leading 0.
        DB::table('patients')->where('id', $existing->id)->update(['phone_e164' => null]);

        $bytes = XlsxFactory::make([
            ['Name', 'Phone', 'Address', 'Age', 'Gender'],
            ['فاطمه احمد', '01012345678', 'Cairo', '30', 'Female'],
            ['محمد أحمد', '01012345678', 'Cairo', '8', 'Male'],
            ['Omar Adel', '01112345678', 'Giza', '40', 'Male'],
            ['Mona Adel', '01112345678', 'Giza', '12', 'Female'],
            ['omar  adel', '01112345678', 'Giza', '40', 'Male'],
        ]);

        $preview = $this->upload($bytes);
        $preview->assertOk();
        $preview->assertJsonPath('data.counts.valid', 3);
        $preview->assertJsonPath('data.counts.duplicates', 2);
        $preview->assertJsonPath('data.preview.0.status', 'duplicate');
        $preview->assertJsonPath('data.preview.0.issues.0.code', 'duplicate_existing');
        $preview->assertJsonPath('data.preview.1.status', 'valid');
        $preview->assertJsonPath('data.preview.1.issues.0.code', 'phone_shared_existing');
        $this->assertCount(1, $preview->json('data.preview.1.issues'));
        $this->assertStringContainsString('فاطمة أحمد', (string) $preview->json('data.preview.1.issues.0.message'));
        $preview->assertJsonPath('data.preview.2.issues', []);
        $preview->assertJsonPath('data.preview.3.status', 'valid');
        $preview->assertJsonPath('data.preview.3.issues.0.code', 'phone_shared_in_file');
        $this->assertStringContainsString('4', (string) $preview->json('data.preview.3.issues.0.message'));
        $preview->assertJsonPath('data.preview.4.status', 'duplicate');
        $preview->assertJsonPath('data.preview.4.issues.0.code', 'duplicate_in_file');
        $this->assertContains(__('patient_import.phone_shared', ['count' => 2]), $preview->json('data.warnings'));

        $confirm = $this->postJson('/api/v1/patients/import/'.$preview->json('data.job_id').'/confirm');
        $confirm->assertOk();
        $confirm->assertJsonPath('data.created', 3);
        $confirm->assertJsonPath('data.skipped_duplicates', 2);

        $this->assertSame(2, Patient::query()->whereIn('phone', ['01012345678', '1012345678'])->count());
        $this->assertSame(1, Patient::query()->where('full_name', 'محمد أحمد')->count());
        $this->assertSame(0, Patient::query()->where('full_name', 'فاطمه احمد')->count());
        $this->assertSame(['Mona Adel', 'Omar Adel'], Patient::query()->where('phone', '01112345678')->orderBy('full_name')->pluck('full_name')->all());
    }

    public function test_an_imported_age_grows_on_each_anniversary_of_the_import(): void
    {
        $this->actingAsTenantUser();
        config(['clinic.timezone' => 'Africa/Cairo']);
        $patient = Patient::factory()->create([
            'tenant_id' => app(CurrentTenant::class)->id(),
            'date_of_birth' => null,
            'age_years' => 22,
        ]);
        // 23:30 UTC on 28 February is already 1 March in Cairo: the age was recorded on 1 March.
        DB::table('patients')->where('id', $patient->id)->update(['created_at' => '2025-02-28 23:30:00+00']);
        $patient->refresh();

        $this->assertSame(22, $patient->resolvedAge('2025-03-01'));
        $this->assertSame(22, $patient->resolvedAge('2026-02-28'));
        $this->assertSame(23, $patient->resolvedAge('2026-03-01'));
        $this->assertSame(27, $patient->resolvedAge('2030-06-15'));
        $this->assertSame(22, $patient->resolvedAge('2024-01-01'));

        $patient->forceFill(['date_of_birth' => '2000-06-01'])->save();
        $this->assertSame(26, $patient->refresh()->resolvedAge('2026-06-01'));
    }

    public function test_cancel_discards_the_staged_file(): void
    {
        $this->actingAsTenantUser();
        $job = $this->upload($this->patients([['Ali Hassan', '01012345678', 'Cairo', '22']]))->json('data.job_id');

        $this->deleteJson('/api/v1/patients/import/'.$job)->assertOk();
        $this->postJson('/api/v1/patients/import/'.$job.'/confirm')->assertNotFound();
        $this->assertSame(0, Patient::query()->count());
    }

    public function test_error_report_neutralizes_formula_text(): void
    {
        $this->actingAsTenantUser();
        $bytes = $this->patients([
            ['=HYPERLINK("https://example.com","x")', '01012345678', 'Cairo', '22'],
            ['Ali Hassan', '01112345678', 'Cairo', '@SUM(1+1)'],
        ]);
        $job = $this->upload($bytes)->json('data.job_id');
        $this->postJson('/api/v1/patients/import/'.$job.'/confirm')->assertOk()->assertJsonPath('data.created', 0);

        $report = $this->get('/api/v1/patients/import/'.$job.'/errors');
        $report->assertOk();
        $report->assertHeader('content-disposition', 'attachment; filename="patient-import-errors.xlsx"');
        $report->assertHeader('X-Content-Type-Options', 'nosniff');
        $xml = (new XlsxReader)->read($report->getContent(), ImportLimits::make(), new Deadline(5000));
        $texts = [];

        foreach ($xml->sheets[0]->rows as $row) {
            foreach ($row['cells'] as $cell) {
                $texts[] = (string) $cell->text;
            }
        }

        $this->assertTrue(collect($texts)->contains(static fn (string $text): bool => str_starts_with($text, "'=")));
        $this->assertTrue(collect($texts)->contains(static fn (string $text): bool => str_starts_with($text, "'@")));
    }

    public function test_anonymous_and_users_without_permission_cannot_import(): void
    {
        $this->postJson('/api/v1/patients/import/preview')->assertUnauthorized();

        $user = $this->actingAsTenantUser(role: UserRole::RECEPTIONIST);
        ClinicRolePermission::query()->create([
            'tenant_id' => $user->tenant_id,
            'role' => 'receptionist',
            'permissions' => ['patient:create' => false],
        ]);

        $this->upload($this->patients([['Ali Hassan', '01012345678', 'Cairo', '22']]))->assertForbidden();
    }

    public function test_rate_limit_counts_uploads(): void
    {
        $this->actingAsTenantUser();
        config(['patient_import.rateLimitAttempts' => 2]);

        $this->upload('not-a-workbook', 'patients.xlsx')->assertUnprocessable();
        $this->upload('not-a-workbook', 'patients.xlsx')->assertUnprocessable();
        $this->upload('not-a-workbook', 'patients.xlsx')->assertStatus(429);
    }

    public function test_wrong_content_type_does_not_decide_the_file(): void
    {
        $this->actingAsTenantUser();
        $this->upload(
            $this->patients([['Ali Hassan', '01012345678', 'Cairo', '22']]),
            'patients.xlsx',
            'application/octet-stream',
        )->assertOk();

        $this->upload(
            '<?php echo 1; '.str_repeat('A', 200),
            'evil.xlsx',
            'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
        )->assertUnprocessable()
            ->assertJsonPath('message', __('patient_import.not_xlsx'));
    }

    public function test_honest_workbook_problems_are_specific_and_hostile_files_are_generic(): void
    {
        $this->actingAsTenantUser();

        $honest = [
            'empty' => ['', 'a.xlsx', 'empty_file'],
            'tiny' => ["PK\x03\x04".str_repeat('x', 20), 'a.xlsx', 'file_too_small'],
            'ole' => ["\xD0\xCF\x11\xE0\xA1\xB1\x1A\xE1".str_repeat("\0", 200), 'legacy.xlsx', 'encrypted_or_xls'],
            'macros' => [XlsxFactory::make($this->grid(), ['extra_parts' => ['xl/vbaProject.bin' => 'VBA']]), 'macros.xlsx', 'macros'],
            'links' => [XlsxFactory::make($this->grid(), ['extra_parts' => ['xl/externalLinks/externalLink1.xml' => '<externalLink/>']]), 'links.xlsx', 'external_links'],
            'ole-object' => [XlsxFactory::make($this->grid(), ['extra_parts' => ['xl/embeddings/oleObject1.bin' => 'OLE']]), 'ole.xlsx', 'embeddings'],
            'activex' => [XlsxFactory::make($this->grid(), ['extra_parts' => ['xl/activeX/activeX1.xml' => '<activeX/>']]), 'activex.xlsx', 'embeddings'],
            'huge-cell' => [XlsxFactory::make([
                ['Name', 'Phone', 'Address', 'Age', 'Gender'],
                [str_repeat('A', 1_000_000), '01012345678', 'Cairo', '22', 'Male'],
            ]), 'huge.xlsx', 'cell_too_long'],
            'truncated' => ["PK\x03\x04".str_repeat('x', 200), 'truncated.xlsx', 'damaged'],
        ];

        foreach ($honest as $label => [$bytes, $name, $code]) {
            $response = $this->upload($bytes, $name);
            $response->assertUnprocessable();
            $expected = $code === 'cell_too_long'
                ? __('patient_import.cell_too_long', ['max' => 2000])
                : __('patient_import.'.$code);
            $this->assertSame($expected, $response->json('message'), $label);
        }

        config([
            'patient_import.maxEntryUncompressedBytes' => 2000,
            'patient_import.maxUncompressedBytes' => 4000,
            'patient_import.maxCompressionRatio' => 5,
            'patient_import.minFileBytes' => 32,
        ]);

        $hostile = [
            'text' => 'hello world '.str_repeat('A', 200),
            'php' => '<?php echo 1; '.str_repeat('A', 200),
            'js' => 'alert(1); '.str_repeat('A', 200),
            'html' => '<html></html>'.str_repeat('A', 200),
            'svg' => '<svg xmlns="http://www.w3.org/2000/svg"></svg>'.str_repeat('A', 200),
            'exe' => "MZ\x90\x00".str_repeat("\0", 200),
            'elf' => "\x7FELF".str_repeat("\0", 200),
            'pdf' => "%PDF-1.4\n".str_repeat('A', 200),
            'png' => "\x89PNG\r\n\x1a\n".str_repeat('A', 200),
            'gzip' => "\x1F\x8B\x08".str_repeat("\0", 200),
            'docx' => $this->package('word/document.xml', 'application/vnd.openxmlformats-officedocument.wordprocessingml.document.main+xml'),
            'pptx' => $this->package('ppt/presentation.xml', 'application/vnd.openxmlformats-officedocument.presentationml.presentation.main+xml'),
            'jar' => RawZip::make([['name' => 'META-INF/MANIFEST.MF', 'data' => str_repeat('A', 200)]]),
            'zip' => RawZip::make([['name' => 'readme.txt', 'data' => str_repeat('A', 200)]]),
            'slip' => RawZip::make([['name' => '../evil.xml', 'data' => str_repeat('A', 200)]]),
            'duplicate' => RawZip::make([
                ['name' => '[Content_Types].xml', 'data' => str_repeat('A', 80)],
                ['name' => '[Content_Types].xml', 'data' => str_repeat('B', 80)],
            ]),
            'bomb' => RawZip::make([[
                'name' => '[Content_Types].xml',
                'data' => str_repeat('A', 8000),
                'method' => 8,
                'declared' => 20,
            ]]),
        ];

        foreach ($hostile as $label => $bytes) {
            $response = $this->upload($bytes, 'evil.xlsx', 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet');
            $response->assertUnprocessable();
            $this->assertSame(__('patient_import.not_xlsx'), $response->json('message'), $label);
            $this->assertStringNotContainsString('libxml', (string) $response->getContent());
            $this->assertStringNotContainsString('storage', strtolower((string) $response->getContent()));
        }

        $bomb = AuditLog::query()->where('action', AuditAction::PATIENT_IMPORT)->get()
            ->first(fn (AuditLog $log): bool => ($log->new_values['code'] ?? null) === 'zip_bomb');
        $this->assertNotNull($bomb);
        $encoded = json_encode($bomb->new_values);
        $this->assertIsString($encoded);
        $this->assertStringNotContainsString('01012345678', $encoded);
    }

    public function test_file_names(): void
    {
        $this->actingAsTenantUser();
        $bytes = $this->patients([['Ali Hassan', '01012345678', 'Cairo', '22']]);

        $this->upload($bytes, 'a.XLSX')->assertOk();
        $this->upload($bytes, 'a.xlsx.php')->assertUnprocessable()->assertJsonPath('message', __('patient_import.wrong_extension'));
        $this->upload($bytes, 'no-extension')->assertUnprocessable()->assertJsonPath('message', __('patient_import.wrong_extension'));
        $this->upload($bytes, str_repeat('a', 210).'.xlsx')->assertUnprocessable()->assertJsonPath('message', __('patient_import.name_too_long'));

        foreach (['a.php.xlsx', 'a.xlsx%00.png', '../../a.xlsx', "ok\u{202E}xlsx.xlsx"] as $name) {
            $response = $this->upload($bytes, $name);
            $this->assertSame(
                422,
                $response->status(),
                $name.' got '.$response->status().' '.substr((string) $response->getContent(), 0, 300),
            );
            $response->assertJsonPath('message', __('patient_import.not_xlsx'));
        }
    }

    public function test_oversize_file_is_rejected(): void
    {
        $this->actingAsTenantUser();
        config(['patient_import.maxFileBytes' => 200, 'patient_import.minFileBytes' => 16]);

        $this->upload($this->patients([['Ali Hassan', '01012345678', 'Cairo', '22']]))
            ->assertUnprocessable()
            ->assertJsonPath('message', __('patient_import.too_large'));
    }

    public function test_doctype_is_rejected_without_a_technical_message(): void
    {
        $this->actingAsTenantUser();
        $bytes = XlsxFactory::make($this->grid());
        $files = InMemoryZip::extract($bytes, ImportLimits::make(), new Deadline(5000));
        $files['xl/workbook.xml'] = '<!DOCTYPE foo [<!ENTITY xxe SYSTEM "file:///etc/passwd">]><workbook>&xxe;</workbook>';

        $this->upload(StoredZip::create($files))
            ->assertUnprocessable()
            ->assertJsonPath('message', __('patient_import.not_xlsx'));
    }

    public function test_a_unique_violation_during_insert_is_a_skipped_row_and_other_failures_roll_back(): void
    {
        $this->actingAsTenantUser();
        $tenantId = (string) app(CurrentTenant::class)->id();
        $service = app(PatientImportService::class);

        DB::statement('CREATE UNIQUE INDEX patients_import_phone_test ON patients (tenant_id, phone)');

        $inserted = $service->insertValidRows($tenantId, [
            $this->row(4, 'Ali Hassan', '01012345678'),
            $this->row(5, 'Sara Ahmed', '01012345678'),
        ]);

        $this->assertSame(1, $inserted['created']);
        $this->assertCount(1, $inserted['skipped']);
        $this->assertSame(1, Patient::query()->count());

        DB::statement('DROP INDEX patients_import_phone_test');
        DB::statement("ALTER TABLE patients ADD CONSTRAINT patients_import_block CHECK (full_name <> 'Blocked Name')");

        try {
            $service->insertValidRows($tenantId, [
                $this->row(6, 'Hala Nabil', '01112345678'),
                $this->row(7, 'Blocked Name', '01212345678'),
            ]);
            $this->fail('The check constraint should reject the second row.');
        } catch (QueryException) {
            $this->assertSame(1, Patient::query()->count());
        } finally {
            DB::statement('ALTER TABLE patients DROP CONSTRAINT patients_import_block');
        }
    }

    /**
     * @param  list<list<string>>  $rows
     */
    private function patients(array $rows): string
    {
        return XlsxFactory::make(array_merge([
            ['Name', 'Phone', 'Address', 'Age', 'Gender'],
        ], array_map(static function (array $row): array {
            if (count($row) === 4) {
                $row[] = 'Male';
            }

            return $row;
        }, $rows)));
    }

    /**
     * @return list<list<string>>
     */
    private function grid(): array
    {
        return [
            ['Name', 'Phone', 'Address', 'Age', 'Gender'],
            ['Ali Hassan', '01012345678', 'Cairo', '22', 'Male'],
        ];
    }

    private function upload(string $bytes, string $name = 'patients.xlsx', string $mime = 'application/octet-stream'): TestResponse
    {
        $path = tempnam(sys_get_temp_dir(), 'xlsx');
        $this->assertNotFalse($path);
        file_put_contents($path, $bytes);
        $file = new UploadedFile($path, $name, $mime, null, true);

        try {
            return $this->withHeaders(['Accept' => 'application/json'])
                ->post('/api/v1/patients/import/preview', ['file' => $file]);
        } finally {
            @unlink($path);
        }
    }

    private function package(string $part, string $type): string
    {
        return RawZip::make([
            ['name' => '[Content_Types].xml', 'data' => '<?xml version="1.0"?><Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Override PartName="/'.$part.'" ContentType="'.$type.'"/></Types>'],
            ['name' => '_rels/.rels', 'data' => '<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="'.$part.'"/></Relationships>'],
            ['name' => $part, 'data' => '<document>'.str_repeat('A', 80).'</document>'],
        ]);
    }

    private function row(int $number, string $name, string $phone): ParsedRow
    {
        return new ParsedRow($number, $name, $phone, 'Cairo', '22', $name, $phone, '+20'.substr($phone, 1), 'Cairo', null, 22, 'Male', 'male', []);
    }
}
