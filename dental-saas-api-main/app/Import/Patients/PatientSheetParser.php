<?php

declare(strict_types=1);

namespace App\Import\Patients;

use App\Import\ImportFailure;
use App\Import\ImportLimits;
use App\Import\TextSanitizer;
use App\Import\Xlsx\Cell;
use App\Import\Xlsx\Workbook;
use App\Import\Xlsx\Worksheet;

/**
 * Turns a workbook into patient rows. Column headers are data, never property names.
 * The returned objects only ever contain the fixed patient fields.
 */
final class PatientSheetParser
{
    private readonly NameParser $names;

    private readonly PhoneParser $phones;

    private readonly AddressParser $addresses;

    private readonly AgeParser $ages;

    private readonly GenderParser $genders;

    private readonly HeaderMapper $headers;

    public function __construct(private readonly ImportLimits $limits)
    {
        $this->names = new NameParser($limits->maxNameLength);
        $this->phones = new PhoneParser($limits->phoneRegion);
        $this->addresses = new AddressParser($limits->maxAddressLength);
        $this->ages = new AgeParser($limits);
        $this->genders = new GenderParser;
        $this->headers = new HeaderMapper;
    }

    public function parse(Workbook $workbook, string $today, ?string $forcedOrder = null): ParsedSheet
    {
        $sheet = $this->selectSheet($workbook);
        $header = $this->header($sheet);
        $order = $this->dateOrder($sheet, $header, $forcedOrder);
        $mergedRows = $this->mergedRowSpans($header['match'], $sheet);
        $rows = [];

        foreach ($sheet->rows as $record) {
            if ($record['row'] <= $header['row']) {
                continue;
            }

            $parsed = $this->parseRow($record['row'], $record['cells'], $header['match'], $order['order'], $today, $mergedRows);

            if ($parsed === null) {
                continue;
            }

            $rows[] = $parsed;
        }

        if ($rows === []) {
            throw new ImportFailure('no_data');
        }

        $rows = $this->markFileDuplicates($rows);
        $warnings = $header['warnings'];

        if ($order['assumed']) {
            $warnings[] = $order['order'] === 'MDY' ? 'date_order_mdy' : 'date_order_dmy';
        }

        return new ParsedSheet($sheet->name, $order['order'], $order['assumed'], $rows, $warnings, $sheet->blankRows);
    }

    private function selectSheet(Workbook $workbook): Worksheet
    {
        foreach ($workbook->sheets as $sheet) {
            if ($sheet->visible && mb_strtolower($sheet->name) === 'users') {
                return $sheet;
            }
        }

        foreach ($workbook->sheets as $sheet) {
            if (mb_strtolower($sheet->name) === 'users') {
                return $sheet;
            }
        }

        foreach ($workbook->sheets as $sheet) {
            if ($sheet->visible) {
                return $sheet;
            }
        }

        throw new ImportFailure('no_sheet');
    }

    /**
     * @return array{row: int, match: HeaderMatch, warnings: list<string>}
     */
    private function header(Worksheet $sheet): array
    {
        $best = null;
        $bestRow = null;

        foreach ($sheet->rows as $record) {
            if ($record['row'] > $this->limits->headerScanRows) {
                continue;
            }

            $match = $this->headers->match($record['cells']);

            if ($best === null || $match->score > $best->score) {
                $best = $match;
                $bestRow = $record['row'];
            }
        }

        if ($best === null || $best->score === 0 || $bestRow === null) {
            throw new ImportFailure('no_header');
        }

        if ($best->duplicateFields !== []) {
            throw new ImportFailure('duplicate_headers', params: [
                'names' => implode(', ', $best->duplicateFields),
            ]);
        }

        $missing = [];

        foreach (['name', 'phone', 'address', 'gender'] as $required) {
            if (! in_array($required, $best->fields, true)) {
                $missing[] = $required;
            }
        }

        if (! in_array('age', $best->fields, true) && ! in_array('dob', $best->fields, true)) {
            $missing[] = 'age';
        }

        if ($missing !== []) {
            throw new ImportFailure('missing_columns', params: [
                'missing' => implode(', ', $missing),
                'found' => implode(', ', array_values($best->labels)) ?: '-',
            ]);
        }

        $warnings = [];

        if ($best->ignored !== []) {
            $warnings[] = 'ignored_columns:'.implode(', ', $best->ignored);
        }

        return ['row' => $bestRow, 'match' => $best, 'warnings' => $warnings];
    }

    /**
     * @param  array{row: int, match: HeaderMatch, warnings: list<string>}  $header
     * @return array{order: string, assumed: bool}
     */
    private function dateOrder(Worksheet $sheet, array $header, ?string $forcedOrder): array
    {
        $columns = array_keys(array_filter(
            $header['match']->fields,
            static fn (string $field): bool => $field === 'age' || $field === 'dob',
        ));
        $dmy = false;
        $mdy = false;
        $ambiguous = false;

        foreach ($sheet->rows as $record) {
            if ($record['row'] <= $header['row']) {
                continue;
            }

            foreach ($record['cells'] as $cell) {
                if (! in_array($cell->column, $columns, true)) {
                    continue;
                }

                $evidence = $this->ages->evidence($cell);
                $dmy = $dmy || $evidence === 'dmy';
                $mdy = $mdy || $evidence === 'mdy';
                $ambiguous = $ambiguous || $evidence === 'ambiguous';
            }
        }

        if ($dmy && $mdy) {
            throw new ImportFailure('mixed_dates');
        }

        if ($dmy) {
            return ['order' => 'DMY', 'assumed' => false];
        }

        if ($mdy) {
            return ['order' => 'MDY', 'assumed' => false];
        }

        $order = strtoupper((string) $forcedOrder);

        if (! in_array($order, ['DMY', 'MDY'], true)) {
            $order = $this->limits->dateOrder === 'MDY' ? 'MDY' : 'DMY';
        }

        return ['order' => $order, 'assumed' => $ambiguous];
    }

    /**
     * @param  list<Cell>  $cells
     * @param  list<array{0: int, 1: int}>  $mergedRows
     */
    private function parseRow(int $rowNumber, array $cells, HeaderMatch $header, string $dateOrder, string $today, array $mergedRows): ?ParsedRow
    {
        $byField = [];

        foreach ($header->fields as $column => $field) {
            $byField[$field] = $this->cellAt($cells, $column);
        }

        if ($this->rowIsBlank($byField)) {
            return null;
        }

        $nameCell = $byField['name'] ?? null;
        $phoneCell = $byField['phone'] ?? null;
        $addressCell = $byField['address'] ?? null;
        $ageCell = $byField['age'] ?? null;
        $dobCell = $byField['dob'] ?? null;
        $genderCell = $byField['gender'] ?? null;
        $issues = [];
        $label = $header->labels;

        $name = $this->applyText($nameCell, $this->names, $rowNumber, $label['name'] ?? 'Name', 'name_required', $issues);
        $phone = $this->applyPhone($phoneCell, $rowNumber, $label['phone'] ?? 'Phone', $issues);
        $address = $this->applyText($addressCell, $this->addresses, $rowNumber, $label['address'] ?? 'Address', 'address_required', $issues);
        $gender = $this->applyText($genderCell, $this->genders, $rowNumber, $label['gender'] ?? 'Gender', 'gender_required', $issues);
        $age = $this->resolveAge($ageCell, $dobCell, $dateOrder, $today, $rowNumber, $label, $issues);

        if ($this->merged($rowNumber, $mergedRows)) {
            $issues[] = new RowIssue($rowNumber, $label['name'] ?? 'Name', '', 'merged_cell', true);
        }

        return new ParsedRow(
            $rowNumber,
            TextSanitizer::excerpt($nameCell?->display() ?? ''),
            TextSanitizer::excerpt($phoneCell?->display() ?? ''),
            TextSanitizer::excerpt($addressCell?->display() ?? ''),
            TextSanitizer::excerpt(trim(($ageCell?->display() ?? '').' '.($dobCell?->display() ?? ''))),
            $name,
            $phone?->stored,
            $phone?->e164,
            $address,
            $age['dob'],
            $age['years'],
            TextSanitizer::excerpt($genderCell?->display() ?? ''),
            $gender,
            $issues,
        );
    }

    /**
     * @param  array<string, Cell|null>  $byField
     */
    private function rowIsBlank(array $byField): bool
    {
        foreach ($byField as $cell) {
            if ($cell !== null && ! $cell->isBlank()) {
                return false;
            }
        }

        return true;
    }

    /**
     * @param  list<Cell>  $cells
     */
    private function cellAt(array $cells, int $column): ?Cell
    {
        foreach ($cells as $cell) {
            if ($cell->column === $column) {
                return $cell;
            }
        }

        return null;
    }

    /**
     * @param  list<RowIssue>  $issues
     */
    private function applyText(?Cell $cell, NameParser|AddressParser|GenderParser $parser, int $row, string $column, string $emptyCode, array &$issues): ?string
    {
        if ($cell === null || $cell->isBlank()) {
            $issues[] = new RowIssue($row, $column, '', $emptyCode);

            return null;
        }

        if ($this->rejectSpecialCell($cell, $row, $column, $issues)) {
            return null;
        }

        $result = $parser->parse((string) $cell->text);

        if (! $result->ok) {
            $issues[] = new RowIssue($row, $column, TextSanitizer::excerpt($cell->display()), (string) $result->errorCode);

            return null;
        }

        return $result->value;
    }

    /**
     * @param  list<RowIssue>  $issues
     */
    private function applyPhone(?Cell $cell, int $row, string $column, array &$issues): ?PhoneValue
    {
        if ($cell === null || $cell->isBlank()) {
            $issues[] = new RowIssue($row, $column, '', 'phone_required');

            return null;
        }

        if ($cell->kind === 'formula') {
            $issues[] = new RowIssue($row, $column, TextSanitizer::excerpt($cell->display()), 'formula_no_value');

            return null;
        }

        if ($cell->kind === 'error') {
            $issues[] = new RowIssue($row, $column, TextSanitizer::excerpt($cell->display()), 'excel_error');

            return null;
        }

        if ($cell->kind === 'bool' || $cell->kind === 'unexpected') {
            $issues[] = new RowIssue($row, $column, TextSanitizer::excerpt($cell->display()), 'unexpected_cell');

            return null;
        }

        $raw = $cell->kind === 'number' ? (string) $cell->number : (string) $cell->text;
        $result = $this->phones->parse($raw, $cell->precisionLost || ($cell->kind === 'number' && str_contains((string) $cell->number, '.')));

        if ($result->errorCode !== null) {
            $issues[] = new RowIssue($row, $column, TextSanitizer::excerpt($cell->display()), $result->errorCode);

            return null;
        }

        return $result;
    }

    /**
     * @param  array<string, string>  $labels
     * @param  list<RowIssue>  $issues
     * @return array{dob: ?string, years: ?int}
     */
    private function resolveAge(?Cell $ageCell, ?Cell $dobCell, string $dateOrder, string $today, int $row, array $labels, array &$issues): array
    {
        $ageColumn = $labels['age'] ?? $labels['dob'] ?? 'Age';
        $age = $ageCell === null ? AgeValue::empty() : $this->oneAge($ageCell, $dateOrder, $today, $row, $labels['age'] ?? $ageColumn, $issues);
        $dob = $dobCell === null ? AgeValue::empty() : $this->oneAge($dobCell, $dateOrder, $today, $row, $labels['dob'] ?? $ageColumn, $issues);

        if ($age->isEmpty() && $dob->isEmpty() && ! $this->alreadyErrored($issues, $row)) {
            $issues[] = new RowIssue($row, $ageColumn, '', 'age_required');

            return ['dob' => null, 'years' => null];
        }

        if ($age->errorCode !== null || $dob->errorCode !== null) {
            return ['dob' => null, 'years' => null];
        }

        $dobIso = $dob->dateOfBirth ?? $age->dateOfBirth;
        $years = $age->years;

        if ($dob->dateOfBirth !== null && $age->years !== null) {
            $computed = AgeCalculator::completedYears($dob->dateOfBirth, $today);

            if (abs($computed - $age->years) > 1) {
                $issues[] = new RowIssue($row, $ageColumn, TextSanitizer::excerpt(($ageCell?->display() ?? '').' / '.($dobCell?->display() ?? '')), 'age_dob_conflict');

                return ['dob' => null, 'years' => null];
            }

            $years = null;
        }

        if ($dobIso === null && $years === null && ! $this->alreadyErrored($issues, $row)) {
            $issues[] = new RowIssue($row, $ageColumn, '', 'age_required');
        }

        return ['dob' => $dobIso, 'years' => $dobIso === null ? $years : null];
    }

    /**
     * @param  list<RowIssue>  $issues
     */
    private function oneAge(Cell $cell, string $dateOrder, string $today, int $row, string $column, array &$issues): AgeValue
    {
        if ($cell->isBlank()) {
            return AgeValue::empty();
        }

        $value = $this->ages->parse($cell, $dateOrder, $today);

        if ($value->errorCode !== null) {
            $issues[] = new RowIssue($row, $column, TextSanitizer::excerpt($cell->display()), $value->errorCode);
        }

        return $value;
    }

    /**
     * @param  list<RowIssue>  $issues
     */
    private function alreadyErrored(array $issues, int $row): bool
    {
        foreach ($issues as $issue) {
            if ($issue->row === $row && ! $issue->warning && str_starts_with($issue->code, 'age')) {
                return true;
            }
        }

        return false;
    }

    /**
     * @param  list<RowIssue>  $issues
     */
    private function rejectSpecialCell(Cell $cell, int $row, string $column, array &$issues): bool
    {
        $code = match ($cell->kind) {
            'formula' => 'formula_no_value',
            'error' => 'excel_error',
            'bool', 'unexpected', 'number', 'date' => 'unexpected_cell',
            default => null,
        };

        if ($code === null) {
            return false;
        }

        $issues[] = new RowIssue($row, $column, TextSanitizer::excerpt($cell->display()), $code);

        return true;
    }

    /**
     * Row spans covered by a merge that touches a patient column, sorted and joined once, so
     * each row is a binary search instead of a pass over every merge.
     *
     * @return list<array{0: int, 1: int}>
     */
    private function mergedRowSpans(HeaderMatch $header, Worksheet $sheet): array
    {
        $columns = array_keys($header->fields);
        $spans = [];

        foreach ($sheet->merges as [$c1, $r1, $c2, $r2]) {
            if ($r1 > $r2) {
                continue;
            }

            foreach ($columns as $column) {
                if ($column >= $c1 && $column <= $c2) {
                    $spans[] = [$r1, $r2];
                    break;
                }
            }
        }

        usort($spans, static fn (array $a, array $b): int => $a[0] <=> $b[0]);
        $joined = [];

        foreach ($spans as [$start, $end]) {
            $last = count($joined) - 1;

            if ($last >= 0 && $start <= $joined[$last][1] + 1) {
                $joined[$last][1] = max($joined[$last][1], $end);

                continue;
            }

            $joined[] = [$start, $end];
        }

        return $joined;
    }

    /**
     * @param  list<array{0: int, 1: int}>  $spans
     */
    private function merged(int $rowNumber, array $spans): bool
    {
        $low = 0;
        $high = count($spans) - 1;

        while ($low <= $high) {
            $middle = intdiv($low + $high, 2);

            if ($rowNumber < $spans[$middle][0]) {
                $high = $middle - 1;
            } elseif ($rowNumber > $spans[$middle][1]) {
                $low = $middle + 1;
            } else {
                return true;
            }
        }

        return false;
    }

    /**
     * @param  list<ParsedRow>  $rows
     * @return list<ParsedRow>
     */
    private function markFileDuplicates(array $rows): array
    {
        $people = [];
        $phones = [];

        foreach ($rows as $index => $row) {
            $person = $row->personKey();
            $phone = $row->phoneKey();

            if ($row->status() !== 'valid' || $person === null || $phone === null) {
                continue;
            }

            if (isset($people[$person])) {
                $rows[$index] = $row->withDuplicate($people[$person], false);

                continue;
            }

            if (isset($phones[$phone])) {
                // Another person on the same mobile (a parent and a child): imported, with a note.
                $rows[$index] = $row->withWarning(new RowIssue(
                    $row->rowNumber,
                    'Phone',
                    $row->rawPhone,
                    'phone_shared_in_file',
                    true,
                    ['other_row' => $phones[$phone]],
                ));
            } else {
                $phones[$phone] = $row->rowNumber;
            }

            $people[$person] = $row->rowNumber;
        }

        return $rows;
    }
}
