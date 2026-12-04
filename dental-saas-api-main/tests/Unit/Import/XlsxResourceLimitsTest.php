<?php

declare(strict_types=1);

namespace Tests\Unit\Import;

use App\Import\Deadline;
use App\Import\ImportFailure;
use App\Import\ImportLimits;
use App\Import\Patients\PatientSheetParser;
use App\Import\Xlsx\InMemoryZip;
use App\Import\Xlsx\StoredZip;
use App\Import\Xlsx\Workbook;
use App\Import\Xlsx\XlsxReader;
use PHPUnit\Framework\TestCase;
use Tests\Support\RawZip;
use Tests\Support\XlsxFactory;

/**
 * A small upload must not cost large memory or time. Each case here was accepted, or ran far
 * past the parse deadline, before the reader and parser enforced these limits.
 */
class XlsxResourceLimitsTest extends TestCase
{
    private const SHEET_HEAD = '<?xml version="1.0" encoding="UTF-8"?><worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main"><sheetData>';

    private const SHEET_TAIL = '</sheetData></worksheet>';

    public function test_cells_without_a_reference_follow_the_previous_cell(): void
    {
        $xlsx = $this->withSheet(
            '<row r="1">'.$this->text('a').$this->text('b').$this->text('c', 'E1').$this->text('d').'</row>',
        );

        $cells = $this->read($xlsx, ImportLimits::make())->sheets[0]->rows[0]['cells'];

        $this->assertSame([1, 2, 5, 6], array_map(static fn ($cell): int => $cell->column, $cells));
    }

    public function test_a_row_holds_at_most_the_column_limit_of_cells(): void
    {
        $limits = ImportLimits::make(['maxColumns' => 5]);

        // Without references every cell used to land in column 1, so the column limit never applied.
        $unreferenced = $this->withSheet('<row r="1">'.str_repeat('<c t="b"/>', 6).'</row>');
        $this->assertSame('too_many_columns', $this->failure($unreferenced, $limits)->errorCode);

        $sameColumn = $this->withSheet('<row r="1">'.str_repeat('<c r="A1" t="b"/>', 6).'</row>');
        $this->assertSame('too_many_columns', $this->failure($sameColumn, $limits)->errorCode);

        $fits = $this->withSheet('<row r="1">'.str_repeat('<c t="b"/>', 5).'</row>');
        $this->assertCount(5, $this->read($fits, $limits)->sheets[0]->rows[0]['cells']);
    }

    public function test_the_deadline_is_checked_inside_a_single_row(): void
    {
        $short = $this->deadlineChecks($this->withSheet('<row r="1">'.str_repeat('<c t="b"/>', 10).'</row>'));
        $long = $this->deadlineChecks($this->withSheet('<row r="1">'.str_repeat('<c t="b"/>', 40).'</row>'));

        // One row used to be read with no check at all, so a single huge row ran past the deadline.
        $this->assertGreaterThanOrEqual(30, $long - $short);
    }

    public function test_merged_ranges_are_capped(): void
    {
        $limits = ImportLimits::make(['maxMergedRanges' => 3]);
        $rows = [['Name', 'Phone']];

        $this->read(XlsxFactory::make($rows, ['merges' => ['A2:A3', 'A4:A5', 'A6:A7']]), $limits);

        $failure = $this->failure(XlsxFactory::make($rows, ['merges' => ['A2:A3', 'A4:A5', 'A6:A7', 'A8:A9']]), $limits);
        $this->assertSame('too_complex', $failure->errorCode);
        $this->assertSame(3, $failure->params['max']);
    }

    public function test_all_sheets_share_one_cell_budget(): void
    {
        $limits = ImportLimits::make(['maxRows' => 3, 'maxColumns' => 2]);
        $rows = [['a', 'b'], ['c', 'd'], ['e', 'f']];

        $this->read(XlsxFactory::make($rows), $limits);

        // Each sheet is inside the row limit; together they hold more cells than one full sheet.
        $failure = $this->failure(XlsxFactory::make($rows, ['extra_sheets' => ['Notes' => [['x']]]]), $limits);
        $this->assertSame('too_complex', $failure->errorCode);
        $this->assertSame(6, $failure->params['max']);
    }

    public function test_too_many_shared_strings_reports_the_string_limit(): void
    {
        $limits = ImportLimits::make(['maxRows' => 1, 'maxColumns' => 1]);
        $files = InMemoryZip::extract(XlsxFactory::make([['a']]), ImportLimits::make(), new Deadline(5000));
        $files['xl/_rels/workbook.xml.rels'] = str_replace(
            '</Relationships>',
            '<Relationship Id="rId9" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/sharedStrings" Target="sharedStrings.xml"/></Relationships>',
            $files['xl/_rels/workbook.xml.rels'],
        );
        $files['xl/sharedStrings.xml'] = '<?xml version="1.0" encoding="UTF-8"?>'
            .'<sst xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main"><si><t>a</t></si><si><t>b</t></si></sst>';

        $failure = $this->failure(StoredZip::create($files), $limits);

        $this->assertSame('too_complex', $failure->errorCode);
        $this->assertSame(1, $failure->params['max']);
    }

    public function test_the_cell_length_limit_counts_characters_not_bytes(): void
    {
        $limits = ImportLimits::make(['maxCellChars' => 10]);

        $tenLetters = str_repeat('م', 10);
        $cells = $this->read(XlsxFactory::make([[$tenLetters]]), $limits)->sheets[0]->rows[0]['cells'];
        $this->assertSame($tenLetters, $cells[0]->raw);

        $this->assertSame('cell_too_long', $this->failure(XlsxFactory::make([[str_repeat('م', 11)]]), $limits)->errorCode);
    }

    public function test_rows_are_flagged_only_inside_merges_that_touch_a_patient_column(): void
    {
        $rows = [['Name', 'Phone', 'Address', 'Age', 'Gender']];

        for ($index = 2; $index <= 9; $index++) {
            $rows[] = ['Patient '.$index, '0101234560'.$index, 'Cairo', '30', 'Male'];
        }

        $merges = [
            'A6:B7',   // rows 6-7, name and phone
            'A2:A3',   // rows 2-3, name
            'C3:C4',   // rows 3-4, joins the span above
            'Z8:Z9',   // not a patient column
            'A9:A8',   // reversed, matches nothing
        ];
        $limits = ImportLimits::make();
        $parsed = (new PatientSheetParser($limits))->parse(
            $this->read(XlsxFactory::make($rows, ['merges' => $merges]), $limits),
            '2026-12-02',
        );

        $flagged = [];

        foreach ($parsed->rows as $row) {
            foreach ($row->issues as $issue) {
                if ($issue->code === 'merged_cell') {
                    $flagged[] = $row->rowNumber;
                }
            }
        }

        $this->assertSame([2, 3, 4, 6, 7], $flagged);
    }

    public function test_an_entry_cannot_inflate_past_its_declared_size(): void
    {
        $data = str_repeat('<row><c t="b"/></row>', 50);

        // Declaring 0 bytes used to skip the declared-size check altogether.
        $zip = RawZip::make([['name' => '[Content_Types].xml', 'data' => $data, 'method' => 8, 'declared' => 0]]);

        $this->assertSame('zip_bomb', $this->zipFailure($zip, ImportLimits::make())->errorCode);
    }

    public function test_inflation_stops_at_the_compression_ratio_limit(): void
    {
        $data = str_repeat('A', 20_000_000);
        $zip = RawZip::make([['name' => '[Content_Types].xml', 'data' => $data, 'method' => 8]]);
        unset($data);

        memory_reset_peak_usage();
        $before = memory_get_usage();
        $failure = $this->zipFailure($zip, ImportLimits::make());
        $grown = memory_get_peak_usage() - $before;

        $this->assertSame('zip_bomb', $failure->errorCode);
        // About 20 KB compressed, so the ratio limit allows about 2 MB. It used to inflate all 20 MB.
        $this->assertLessThan(8_000_000, $grown);
    }

    private function withSheet(string $rows): string
    {
        $files = InMemoryZip::extract(XlsxFactory::make([['x']]), ImportLimits::make(), new Deadline(5000));
        $files['xl/worksheets/sheet1.xml'] = self::SHEET_HEAD.$rows.self::SHEET_TAIL;

        return StoredZip::create($files);
    }

    private function text(string $value, ?string $ref = null): string
    {
        $attribute = $ref === null ? '' : ' r="'.$ref.'"';

        return '<c'.$attribute.' t="inlineStr"><is><t>'.$value.'</t></is></c>';
    }

    private function read(string $bytes, ImportLimits $limits): Workbook
    {
        return (new XlsxReader)->read($bytes, $limits, new Deadline(5000));
    }

    private function deadlineChecks(string $bytes): int
    {
        $checks = 0;
        $deadline = new Deadline(PHP_INT_MAX, static function () use (&$checks): int {
            $checks++;

            return 0;
        });
        (new XlsxReader)->read($bytes, ImportLimits::make(), $deadline);

        return $checks;
    }

    private function failure(string $bytes, ImportLimits $limits): ImportFailure
    {
        try {
            $this->read($bytes, $limits);
        } catch (ImportFailure $failure) {
            return $failure;
        }

        $this->fail('Expected the workbook to be rejected.');
    }

    private function zipFailure(string $bytes, ImportLimits $limits): ImportFailure
    {
        try {
            InMemoryZip::extract($bytes, $limits, new Deadline(5000));
        } catch (ImportFailure $failure) {
            return $failure;
        }

        $this->fail('Expected the archive to be rejected.');
    }
}
