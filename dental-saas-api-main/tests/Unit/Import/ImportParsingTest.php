<?php

declare(strict_types=1);

namespace Tests\Unit\Import;

use App\Import\Deadline;
use App\Import\ImportFailure;
use App\Import\ImportLimits;
use App\Import\Patients\AgeCalculator;
use App\Import\Patients\AgeParser;
use App\Import\Patients\GenderParser;
use App\Import\Patients\PatientSheetParser;
use App\Import\Xlsx\Cell;
use App\Import\Xlsx\ExcelDate;
use App\Import\Xlsx\FileNameGuard;
use App\Import\Xlsx\InMemoryZip;
use App\Import\Xlsx\StoredZip;
use App\Import\Xlsx\XlsxReader;
use PHPUnit\Framework\Attributes\DataProvider;
use PHPUnit\Framework\TestCase;
use Tests\Support\RawZip;
use Tests\Support\XlsxFactory;

class ImportParsingTest extends TestCase
{
    protected function tearDown(): void
    {
        date_default_timezone_set('UTC');
    }

    public function test_excel_serials_ignore_the_process_timezone(): void
    {
        foreach (['Pacific/Auckland', 'America/Los_Angeles', 'UTC'] as $zone) {
            date_default_timezone_set($zone);

            $this->assertSame('1900-01-01', ExcelDate::toDate(1, false));
            $this->assertSame('1900-02-28', ExcelDate::toDate(59, false));
            $this->assertNull(ExcelDate::toDate(60, false));
            $this->assertSame('1900-03-01', ExcelDate::toDate(61, false));
            $this->assertSame('2000-01-01', ExcelDate::toDate(36526, false));
            $this->assertSame('2000-02-29', ExcelDate::toDate(36585, false));
            $this->assertSame('2000-12-01', ExcelDate::toDate(36861, false));
            $this->assertSame('1904-01-01', ExcelDate::toDate(0, true));
            $this->assertSame('1904-01-02', ExcelDate::toDate(1, true));
        }
    }

    #[DataProvider('ages')]
    public function test_completed_years(string $dob, string $today, int $expected): void
    {
        date_default_timezone_set('Pacific/Auckland');
        $this->assertSame($expected, AgeCalculator::completedYears($dob, $today));
        date_default_timezone_set('America/Los_Angeles');
        $this->assertSame($expected, AgeCalculator::completedYears($dob, $today));
    }

    /**
     * @return array<string, array{0: string, 1: string, 2: int}>
     */
    public static function ages(): array
    {
        return [
            'birthday' => ['2000-11-22', '2026-11-22', 26],
            'day before' => ['2000-11-22', '2026-11-21', 25],
            'day after' => ['2000-11-22', '2026-11-23', 26],
            'born today' => ['2026-11-22', '2026-11-22', 0],
            'leap birthday on leap day' => ['2000-02-29', '2024-02-29', 24],
            'leap birthday day before in leap year' => ['2000-02-29', '2024-02-28', 23],
            'leap birthday reached on 1 march' => ['2000-02-29', '2023-03-01', 23],
            'leap birthday not yet on 28 feb' => ['2000-02-29', '2023-02-28', 22],
            'leap birthday in 2026' => ['2000-02-29', '2026-03-01', 26],
            'leap birthday still 25 on 28 feb 2026' => ['2000-02-29', '2026-02-28', 25],
        ];
    }

    public function test_age_text_and_cells(): void
    {
        $parser = new AgeParser(ImportLimits::make());
        $today = '2026-11-22';

        $cases = [
            [$this->number('22'), null, 22],
            [$this->number('22.0'), null, 22],
            [$this->text('22'), null, 22],
            [$this->text('22 years old'), null, 22],
            [$this->text('22 yrs'), null, 22],
            [$this->text('22y'), null, 22],
            [$this->text('22 y/o'), null, 22],
            [$this->text('22yo'), null, 22],
            [$this->text('22-year-old'), null, 22],
            [$this->text('Age: 22'), null, 22],
            [$this->text('22 سنة'), null, 22],
            [$this->text('٢٢ سنوات'), null, 22],
            [$this->text('22 years 3 months'), null, 22],
            [$this->text('2000-12-01'), '2000-12-01', null],
            [$this->text('2000/12/01'), '2000-12-01', null],
            [$this->text('1 Dec 2000'), '2000-12-01', null],
            [$this->text('December 1, 2000'), '2000-12-01', null],
            [$this->text('1 ديسمبر 2000'), '2000-12-01', null],
            [$this->date('2000-12-01'), '2000-12-01', null],
        ];

        foreach ($cases as [$cell, $dob, $years]) {
            $parsed = $parser->parse($cell, 'DMY', $today);
            $this->assertSame($dob, $parsed->dateOfBirth, $cell->display());
            $this->assertSame($years, $parsed->years, $cell->display());
            $this->assertNull($parsed->errorCode, $cell->display());
        }

        $this->assertSame('age_fraction', $parser->parse($this->number('22.5'), 'DMY', $today)->errorCode);
        $this->assertSame('age_negative', $parser->parse($this->number('-1'), 'DMY', $today)->errorCode);
        $this->assertSame('age_range', $parser->parse($this->number('121'), 'DMY', $today)->errorCode);
        $this->assertSame('age_months_only', $parser->parse($this->text('6 months'), 'DMY', $today)->errorCode);
        $this->assertSame('age_ambiguous_digits', $parser->parse($this->text('01122000'), 'DMY', $today)->errorCode);
        $this->assertSame('age_invalid_date', $parser->parse($this->text('31/02/2000'), 'DMY', $today)->errorCode);
        $this->assertSame('age_invalid_date', $parser->parse($this->text('29/02/2001'), 'DMY', $today)->errorCode);
        $this->assertSame('2000-02-29', $parser->parse($this->text('29/02/2000'), 'DMY', $today)->dateOfBirth);
        $this->assertSame('age_future', $parser->parse($this->text('2030-01-01'), 'DMY', $today)->errorCode);
        $this->assertSame('age_unrecognized', $parser->parse($this->text('twenty two'), 'DMY', $today)->errorCode);
        $this->assertSame('age_unrecognized', $parser->parse($this->text('22+'), 'DMY', $today)->errorCode);
        $this->assertSame('age_unrecognized', $parser->parse($this->text('~22'), 'DMY', $today)->errorCode);
        $this->assertSame('age_unrecognized', $parser->parse($this->text('22-25'), 'DMY', $today)->errorCode);
        $this->assertSame('age_unrecognized', $parser->parse($this->text('1990s'), 'DMY', $today)->errorCode);
        $this->assertSame('age_unrecognized', $parser->parse($this->text('N/A'), 'DMY', $today)->errorCode);
        $this->assertSame('date_format_mistake', $parser->parse(new Cell(1, 'number', '22', null, '22', null, true), 'DMY', $today)->errorCode);
        $this->assertSame('formula_no_value', $parser->parse(new Cell(1, 'formula', '=1+1'), 'DMY', $today)->errorCode);
        $this->assertSame('excel_error', $parser->parse(new Cell(1, 'error', '#N/A'), 'DMY', $today)->errorCode);
        $this->assertSame('age_two_digit_year', $parser->parse($this->text('29/02/00'), 'DMY', '2104-03-01')->errorCode);
    }

    public function test_gender_accepts_male_and_female_words(): void
    {
        $parser = new GenderParser;

        foreach (['Male', 'M', 'man', 'ذكر', 'رجل'] as $value) {
            $this->assertSame('male', $parser->parse($value)->value, $value);
        }

        foreach (['Female', 'F', 'woman', 'أنثى', 'انثى'] as $value) {
            $this->assertSame('female', $parser->parse($value)->value, $value);
        }

        $this->assertSame('gender_required', $parser->parse('  ')->errorCode);
        $this->assertSame('gender_placeholder', $parser->parse('N/A')->errorCode);
        $this->assertSame('gender_invalid', $parser->parse('other')->errorCode);
        $this->assertSame('gender_formula', $parser->parse('=1+1')->errorCode);
        $this->assertSame('gender_html', $parser->parse('<b>male</b>')->errorCode);
    }

    public function test_ambiguous_dates_follow_the_chosen_order_and_a_clear_day_does_not(): void
    {
        $parser = new AgeParser(ImportLimits::make());
        $cell = $this->text('12/1/2000');

        $this->assertSame('ambiguous', $parser->evidence($cell));
        $this->assertSame('2000-01-12', $parser->parse($cell, 'DMY', '2026-11-22')->dateOfBirth);
        $this->assertSame('2000-12-01', $parser->parse($cell, 'MDY', '2026-11-22')->dateOfBirth);
        $this->assertSame('dmy', $parser->evidence($this->text('13/1/2000')));
        $this->assertSame('mdy', $parser->evidence($this->text('1/13/2000')));
        $this->assertSame('2000-01-13', $parser->parse($this->text('13/1/2000'), 'MDY', '2026-11-22')->dateOfBirth);
    }

    public function test_a_real_workbook_round_trips_names_dates_and_ignores_the_instructions_sheet(): void
    {
        $bytes = XlsxFactory::make([
            ['Clinic export'],
            [],
            ['Name', 'Phone', 'Address', 'Age', 'Gender', 'role'],
            ['محمد علي', '01012345678', '12 Nile St', ['n' => '36861', 'style' => '1'], 'Male', 'admin'],
            [' ', ' ', ' ', ' ', ' '],
            ['Sara Ahmed', '01098765432', "Line 1\nLine 2", '22 years old', 'Female'],
        ], [
            'sheet' => 'Users',
            'extra_sheets' => [
                'Instructions' => [['Do not import this sheet']],
            ],
            'dimension' => 'A1:XFD1048576',
            'deflate' => true,
            'extra_parts' => [
                'xl/printerSettings/printerSettings1.bin' => 'PRINTER',
                'customXml/item1.xml' => '<item>ok</item>',
            ],
        ]);

        $parsed = (new PatientSheetParser(ImportLimits::make()))->parse(
            (new XlsxReader)->read($bytes, ImportLimits::make(), new Deadline(5000)),
            '2026-11-22',
        );

        $this->assertSame('Users', $parsed->sheetName);
        $this->assertSame('محمد علي', $parsed->rows[0]->fullName);
        $this->assertSame('2000-12-01', $parsed->rows[0]->dateOfBirth);
        $this->assertSame('01012345678', $parsed->rows[0]->phone);
        $this->assertSame('Sara Ahmed', $parsed->rows[1]->fullName);
        $this->assertSame(22, $parsed->rows[1]->ageYears);
        $this->assertSame('Line 1, Line 2', $parsed->rows[1]->address);
        $this->assertSame('male', $parsed->rows[0]->gender);
        $this->assertSame('female', $parsed->rows[1]->gender);
        $this->assertCount(2, $parsed->rows);
    }

    public function test_users_sheet_wins_and_mixed_rows_parse(): void
    {
        $bytes = XlsxFactory::make([
            ['Ignore'],
        ], [
            'sheet' => 'Cover',
            'extra_sheets' => [
                'Users' => [
                    [],
                    [],
                    ['الاسم', 'رقم الهاتف', 'العنوان', 'العمر', 'الجنس'],
                    ['Ali Hassan', '01012345678', 'Cairo', '22', 'ذكر'],
                    ['Nour Adel', '01112345678', 'Giza', '12/1/2000', 'أنثى'],
                ],
            ],
        ]);

        $parsed = (new PatientSheetParser(ImportLimits::make()))->parse(
            (new XlsxReader)->read($bytes, ImportLimits::make(), new Deadline(5000)),
            '2026-11-22',
        );

        $this->assertSame('Users', $parsed->sheetName);
        $this->assertTrue($parsed->dateOrderAssumed);
        $this->assertSame('DMY', $parsed->dateOrder);
        $this->assertCount(2, $parsed->rows);
        $this->assertSame('Ali Hassan', $parsed->rows[0]->fullName);
        $this->assertSame(22, $parsed->rows[0]->ageYears);
        $this->assertNull($parsed->rows[0]->dateOfBirth);
        $this->assertSame('2000-01-12', $parsed->rows[1]->dateOfBirth);
        $this->assertSame('male', $parsed->rows[0]->gender);
        $this->assertSame('female', $parsed->rows[1]->gender);
    }

    public function test_file_names(): void
    {
        $limits = ImportLimits::make();
        $this->assertTrue(FileNameGuard::check('patients.2024.xlsx', $limits)['ok']);
        $this->assertTrue(FileNameGuard::check('a.XLSX', $limits)['ok']);
        $this->assertFalse(FileNameGuard::check('a.xlsx.php', $limits)['ok']);
        $this->assertTrue(FileNameGuard::check('a.php.xlsx', $limits)['hostile']);
        $this->assertFalse(FileNameGuard::check('no-extension', $limits)['ok']);
        $this->assertTrue(FileNameGuard::check('../../a.xlsx', $limits)['hostile']);
        $this->assertTrue(FileNameGuard::check("a.xlsx\0.png", $limits)['hostile']);
        $this->assertTrue(FileNameGuard::check('a.xlsx%00.png', $limits)['hostile']);
        $this->assertTrue(FileNameGuard::check("ok\u{202E}xlsx.xlsx", $limits)['hostile']);
        $this->assertSame('name_too_long', FileNameGuard::check(str_repeat('a', 210).'.xlsx', $limits)['code']);
        $this->assertLessThanOrEqual(120, mb_strlen(FileNameGuard::check(str_repeat('b', 300).'.xlsx', $limits)['display']));
    }

    public function test_hostile_and_broken_containers_are_rejected(): void
    {
        $reader = new XlsxReader;
        $limits = ImportLimits::make(['maxEntryUncompressedBytes' => 2000, 'maxUncompressedBytes' => 4000, 'maxCompressionRatio' => 5]);
        $deadline = new Deadline(5000);

        $rejects = [
            'text' => 'hello',
            'php' => '<?php echo 1;',
            'html' => '<html></html>',
            'svg' => '<svg xmlns="http://www.w3.org/2000/svg"></svg>',
            'js' => 'alert(1)',
            'exe' => "MZ\x90\x00",
            'elf' => "\x7FELF",
            'pdf' => '%PDF-1.4',
            'png' => "\x89PNG\r\n\x1a\n",
            'gzip' => "\x1F\x8B\x08\x00",
            'ole' => "\xD0\xCF\x11\xE0\xA1\xB1\x1A\xE1",
            'empty' => '',
            'truncated' => "PK\x03\x04truncated",
        ];

        foreach ($rejects as $label => $bytes) {
            try {
                $reader->read($bytes, $limits, $deadline);
                $this->fail($label.' was accepted');
            } catch (ImportFailure $failure) {
                $this->assertNotSame('', $failure->errorCode, $label);
            }
        }

        $bomb = RawZip::make([[
            'name' => '[Content_Types].xml',
            'data' => str_repeat('A', 8000),
            'method' => 8,
            'declared' => 20,
        ]]);

        try {
            $reader->read($bomb, $limits, $deadline);
            $this->fail('zip bomb accepted');
        } catch (ImportFailure $failure) {
            $this->assertContains($failure->errorCode, ['zip_bomb', 'too_large']);
        }

        $slip = RawZip::make([[
            'name' => '../evil.xml',
            'data' => '<x/>',
        ]]);
        $this->assertSame('zip_slip', $this->code($reader, $slip, $limits));

        $duplicate = RawZip::make([
            ['name' => '[Content_Types].xml', 'data' => '<Types/>'],
            ['name' => '[Content_Types].xml', 'data' => '<Types/>'],
        ]);
        $this->assertSame('zip_duplicate', $this->code($reader, $duplicate, $limits));
    }

    public function test_macros_links_and_doctype_are_rejected_but_printer_settings_are_not(): void
    {
        $reader = new XlsxReader;
        $limits = ImportLimits::make();
        $deadline = new Deadline(5000);
        $rows = [
            ['Name', 'Phone', 'Address', 'Age', 'Gender'],
            ['Ali Hassan', '01012345678', 'Cairo', '22', 'M'],
        ];

        $macros = XlsxFactory::make($rows, ['extra_parts' => ['xl/vbaProject.bin' => 'VBA']]);
        $this->assertContains($this->code($reader, $macros, $limits), ['macros', 'not_xlsx']);

        $links = XlsxFactory::make($rows, ['extra_parts' => ['xl/externalLinks/externalLink1.xml' => '<externalLink/>']]);
        $this->assertSame('external_links', $this->code($reader, $links, $limits));

        $ole = XlsxFactory::make($rows, ['extra_parts' => ['xl/embeddings/oleObject1.bin' => 'OLE']]);
        $this->assertSame('embeddings', $this->code($reader, $ole, $limits));

        $docx = RawZip::make([[
            'name' => '[Content_Types].xml',
            'data' => '<?xml version="1.0"?><Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types">'
                .'<Override PartName="/word/document.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.document.main+xml"/>'
                .'</Types>',
        ], [
            'name' => '_rels/.rels',
            'data' => '<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">'
                .'<Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="word/document.xml"/>'
                .'</Relationships>',
        ], [
            'name' => 'word/document.xml',
            'data' => '<document/>',
        ]]);
        $this->assertTrue($this->failure($reader, $docx, $limits)->hostile);

        $xxe = XlsxFactory::make($rows);
        $xxe = $this->replaceEntry($xxe, 'xl/workbook.xml', '<!DOCTYPE foo [<!ENTITY xxe SYSTEM "file:///etc/passwd">]><workbook/>');
        $this->assertTrue($this->failure($reader, $xxe, $limits)->hostile);

        $ok = XlsxFactory::make($rows, [
            'extra_parts' => [
                'xl/printerSettings/printerSettings1.bin' => 'PRINTER',
                'docProps/app.xml' => '<Properties/>',
            ],
            'deflate' => true,
        ]);
        $parsed = (new PatientSheetParser($limits))->parse($reader->read($ok, $limits, $deadline), '2026-11-22');
        $this->assertSame('Ali Hassan', $parsed->rows[0]->fullName);
        $this->assertSame('01012345678', $parsed->rows[0]->phone);
    }

    public function test_formula_html_and_duplicate_headers_do_not_become_fields(): void
    {
        $bytes = XlsxFactory::make([
            ['Name', 'Phone', 'Address', 'Age', 'Gender', '__proto__', 'is_admin'],
            ['=1+1', '01012345678', 'Cairo', '22', 'Male', 'admin', 'true'],
            ['<script>alert(1)</script>', '01012345678', 'Cairo', '22', 'Female', 'x', 'y'],
            ['Ali Hassan', '01012345678 / 01112345678', 'Cairo', '22', 'other', 'x', 'y'],
            ['Nour Adel', '01055554444', 'Cairo', ['formula' => '1+1'], 'F'],
        ]);
        $parsed = (new PatientSheetParser(ImportLimits::make()))->parse(
            (new XlsxReader)->read($bytes, ImportLimits::make(), new Deadline(5000)),
            '2026-11-22',
        );

        $this->assertSame('error', $parsed->rows[0]->status());
        $this->assertSame('name_formula', $parsed->rows[0]->issues[0]->code);
        $this->assertSame('name_html', $parsed->rows[1]->issues[0]->code);
        $this->assertSame('phone_multiple', $parsed->rows[2]->issues[0]->code);
        $this->assertContains('gender_invalid', array_map(static fn ($issue) => $issue->code, $parsed->rows[2]->issues));
        $this->assertSame('formula_no_value', $parsed->rows[3]->issues[0]->code);
        $this->assertNotEmpty($parsed->warnings);
    }

    private function number(string $value): Cell
    {
        return new Cell(1, 'number', $value, null, $value);
    }

    private function text(string $value): Cell
    {
        return new Cell(1, 'string', $value, $value);
    }

    private function date(string $value): Cell
    {
        return new Cell(1, 'date', $value, null, null, $value);
    }

    private function code(XlsxReader $reader, string $bytes, ImportLimits $limits): string
    {
        return $this->failure($reader, $bytes, $limits)->errorCode;
    }

    private function failure(XlsxReader $reader, string $bytes, ImportLimits $limits): ImportFailure
    {
        try {
            $reader->read($bytes, $limits, new Deadline(5000));
        } catch (ImportFailure $failure) {
            return $failure;
        }

        $this->fail('Expected the file to be rejected.');
    }

    private function replaceEntry(string $zip, string $name, string $contents): string
    {
        $files = InMemoryZip::extract($zip, ImportLimits::make(), new Deadline(5000));
        $files[$name] = $contents;

        return StoredZip::create($files);
    }
}
