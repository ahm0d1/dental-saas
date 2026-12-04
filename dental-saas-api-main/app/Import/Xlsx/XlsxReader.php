<?php

declare(strict_types=1);

namespace App\Import\Xlsx;

use App\Import\Deadline;
use App\Import\ImportFailure;
use App\Import\ImportLimits;
use App\Import\TextSanitizer;
use XMLReader;

/**
 * Reads one workbook from bytes that have already passed the ZIP checks.
 * workbook.xml, shared strings, styles, and every listed worksheet are parsed. All sheets
 * together may hold at most maxRows x maxColumns cells, and the deadline is checked inside
 * every loop, so one huge row or cell cannot run past it.
 * Formulas are never evaluated. Cached values are read as text or numbers.
 */
final class XlsxReader
{
    private const WORKBOOK_TYPE = 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml';

    private const MACRO_TYPE = 'application/vnd.ms-excel.sheet.macroEnabled.main+xml';

    public function read(string $bytes, ImportLimits $limits, Deadline $deadline): Workbook
    {
        libxml_set_external_entity_loader(static fn (): ?string => null);
        $useInternal = libxml_use_internal_errors(true);

        try {
            $entries = InMemoryZip::extract($bytes, $limits, $deadline);
            $this->rejectDangerousParts($entries);
            $this->rejectDtd($entries);

            $contentTypes = $this->requireEntry($entries, '[Content_Types].xml');
            $rootRels = $this->requireEntry($entries, '_rels/.rels');
            $workbookPart = $this->workbookPart($rootRels);
            $this->assertWorkbookType($contentTypes, $workbookPart);

            $workbookXml = $this->requireEntry($entries, $workbookPart);
            $workbookMeta = $this->readWorkbook($workbookXml, $limits, $deadline);
            $rels = $this->readRelationships($this->requireEntry($entries, $this->relsPath($workbookPart)));
            $styles = $this->readStyles($this->optionalEntry($entries, $this->partFromRels($rels, '/styles', $workbookPart)), $limits, $deadline);
            $shared = $this->readSharedStrings($this->optionalEntry($entries, $this->partFromRels($rels, '/sharedStrings', $workbookPart)), $limits, $deadline);
            $sheets = [];
            $cellBudget = $limits->maxRows * $limits->maxColumns;

            foreach ($workbookMeta['sheets'] as $sheet) {
                $deadline->check();
                $target = $rels[$sheet['id']]['target'] ?? null;

                if (! is_string($target)) {
                    throw new ImportFailure('damaged');
                }

                $part = $this->resolvePath($workbookPart, $target);
                $xml = $this->requireEntry($entries, $part);
                $parsed = $this->readSheet($xml, $limits, $deadline, $workbookMeta['date1904'], $styles, $shared, $cellBudget);
                $sheets[] = new Worksheet($sheet['name'], $sheet['visible'], $parsed['rows'], $parsed['merges'], $parsed['blank']);
            }

            return new Workbook($workbookMeta['date1904'], $sheets);
        } catch (ImportFailure $failure) {
            throw $failure;
        } catch (\Throwable) {
            throw new ImportFailure('damaged');
        } finally {
            libxml_clear_errors();
            libxml_use_internal_errors($useInternal);

            libxml_set_external_entity_loader(null);
        }
    }

    /**
     * @param  array<string, string>  $entries
     */
    private function rejectDangerousParts(array $entries): void
    {
        foreach (array_keys($entries) as $name) {
            $lower = strtolower($name);
            $code = match (true) {
                str_contains($lower, 'vbaproject.bin'),
                str_contains($lower, 'vbaprojectsignature.bin'),
                str_contains($lower, 'xl/macrosheets/'),
                str_contains($lower, 'xl/dialogsheets/') => 'macros',
                str_contains($lower, 'xl/activex/'),
                str_contains($lower, 'xl/embeddings/') => 'embeddings',
                str_contains($lower, 'xl/externallinks/'),
                str_contains($lower, 'xl/connections.xml'),
                str_contains($lower, 'xl/querytables/') => 'external_links',
                default => null,
            };

            if ($code !== null) {
                throw new ImportFailure($code);
            }
        }
    }

    /**
     * @param  array<string, string>  $entries
     */
    private function rejectDtd(array $entries): void
    {
        foreach ($entries as $xml) {
            if (preg_match('/<!DOCTYPE|<!ENTITY/i', $xml) === 1) {
                throw new ImportFailure('xml_doctype', hostile: true);
            }
        }
    }

    /**
     * @param  array<string, string>  $entries
     */
    private function requireEntry(array $entries, string $name): string
    {
        $value = $this->optionalEntry($entries, $name);

        if ($value === null) {
            throw new ImportFailure('not_xlsx', hostile: true);
        }

        return $value;
    }

    /**
     * @param  array<string, string>  $entries
     */
    private function optionalEntry(array $entries, ?string $name): ?string
    {
        if ($name === null || $name === '') {
            return null;
        }

        if (isset($entries[$name])) {
            return $entries[$name];
        }

        foreach ($entries as $key => $value) {
            if (strcasecmp($key, $name) === 0) {
                return $value;
            }
        }

        return null;
    }

    private function workbookPart(string $relsXml): string
    {
        foreach ($this->readRelationships($relsXml) as $relationship) {
            if (str_ends_with($relationship['type'], '/officeDocument')) {
                return $this->resolvePath('', $relationship['target']);
            }
        }

        throw new ImportFailure('not_xlsx', hostile: true);
    }

    private function assertWorkbookType(string $contentTypes, string $workbookPart): void
    {
        if (stripos($contentTypes, self::MACRO_TYPE) !== false) {
            throw new ImportFailure('macros');
        }

        $reader = $this->openXml($contentTypes);
        $expected = '/'.ltrim($workbookPart, '/');
        $found = false;

        try {
            while ($reader->read()) {
                if ($reader->nodeType !== XMLReader::ELEMENT || $reader->localName !== 'Override') {
                    continue;
                }

                $part = $this->attr($reader, 'PartName');
                $type = $this->attr($reader, 'ContentType');

                if ($part === null || $type === null) {
                    continue;
                }

                if (strcasecmp($part, $expected) !== 0 && strcasecmp(ltrim($part, '/'), ltrim($workbookPart, '/')) !== 0) {
                    continue;
                }

                $found = true;

                if (strcasecmp($type, self::WORKBOOK_TYPE) !== 0) {
                    throw new ImportFailure(stripos($type, 'macroEnabled') !== false ? 'macros' : 'not_xlsx', hostile: stripos($type, 'macroEnabled') === false);
                }
            }
        } finally {
            $reader->close();
        }

        if (! $found) {
            throw new ImportFailure('not_xlsx', hostile: true);
        }
    }

    /**
     * @return array{date1904: bool, sheets: list<array{name: string, id: string, visible: bool}>}
     */
    private function readWorkbook(string $xml, ImportLimits $limits, Deadline $deadline): array
    {
        $reader = $this->openXml($xml);
        $date1904 = false;
        $sheets = [];

        try {
            while ($reader->read()) {
                $deadline->check();

                if ($reader->nodeType !== XMLReader::ELEMENT) {
                    continue;
                }

                if ($reader->localName === 'workbookPr') {
                    $flag = strtolower((string) $this->attr($reader, 'date1904'));
                    $date1904 = in_array($flag, ['1', 'true'], true);
                }

                if ($reader->localName !== 'sheet') {
                    continue;
                }

                $name = $this->attr($reader, 'name');
                $id = $this->attr($reader, 'id');
                $state = strtolower((string) $this->attr($reader, 'state'));

                if ($name === null || $id === null) {
                    throw new ImportFailure('damaged');
                }

                if (mb_strlen($name) > $limits->maxCellChars) {
                    throw new ImportFailure('cell_too_long', params: ['max' => $limits->maxCellChars]);
                }

                $sheets[] = [
                    'name' => $name,
                    'id' => $id,
                    'visible' => ! in_array($state, ['hidden', 'veryhidden'], true),
                ];
            }
        } finally {
            $reader->close();
        }

        if ($sheets === []) {
            throw new ImportFailure('no_sheet');
        }

        return ['date1904' => $date1904, 'sheets' => $sheets];
    }

    /**
     * @return array<string, array{type: string, target: string}>
     */
    private function readRelationships(string $xml): array
    {
        $reader = $this->openXml($xml);
        $relationships = [];

        try {
            while ($reader->read()) {
                if ($reader->nodeType !== XMLReader::ELEMENT || $reader->localName !== 'Relationship') {
                    continue;
                }

                $id = $this->attr($reader, 'Id');
                $type = $this->attr($reader, 'Type');
                $target = $this->attr($reader, 'Target');

                if ($id === null || $type === null || $target === null) {
                    continue;
                }

                $relationships[$id] = ['type' => $type, 'target' => $target];
            }
        } finally {
            $reader->close();
        }

        return $relationships;
    }

    /**
     * @param  array<string, array{type: string, target: string}>  $rels
     */
    private function partFromRels(array $rels, string $typeSuffix, string $workbookPart): ?string
    {
        foreach ($rels as $relationship) {
            if (str_ends_with($relationship['type'], $typeSuffix)) {
                return $this->resolvePath($workbookPart, $relationship['target']);
            }
        }

        return null;
    }

    /**
     * @return array<int, string> style index => general|date|time
     */
    private function readStyles(?string $xml, ImportLimits $limits, Deadline $deadline): array
    {
        if ($xml === null) {
            return [];
        }

        $reader = $this->openXml($xml);
        /** @var array<int, string> $custom */
        $custom = [];
        $styles = [];
        $inCellXfs = false;
        $cellXfsDepth = 0;

        try {
            while ($reader->read()) {
                $deadline->check();

                if ($reader->nodeType === XMLReader::END_ELEMENT && $reader->localName === 'cellXfs') {
                    $inCellXfs = false;

                    continue;
                }

                if ($reader->nodeType !== XMLReader::ELEMENT) {
                    continue;
                }

                if ($reader->localName === 'numFmt') {
                    $id = $this->attr($reader, 'numFmtId');
                    $code = $this->attr($reader, 'formatCode');

                    if ($id !== null && $code !== null) {
                        if (strlen($code) > $limits->maxCellChars) {
                            throw new ImportFailure('cell_too_long', params: ['max' => $limits->maxCellChars]);
                        }

                        $custom[(int) $id] = $code;
                    }
                }

                if ($reader->localName === 'cellXfs') {
                    $inCellXfs = true;
                    $cellXfsDepth = $reader->depth;
                }

                if ($inCellXfs && $reader->localName === 'xf' && $reader->depth === $cellXfsDepth + 1) {
                    $id = (int) ($this->attr($reader, 'numFmtId') ?? '0');
                    $styles[] = DateFormat::kind($id, $custom[$id] ?? null);
                }
            }
        } finally {
            $reader->close();
        }

        return $styles;
    }

    /**
     * @return list<string>
     */
    private function readSharedStrings(?string $xml, ImportLimits $limits, Deadline $deadline): array
    {
        if ($xml === null) {
            return [];
        }

        $reader = $this->openXml($xml);
        $strings = [];

        try {
            while ($reader->read()) {
                $deadline->check();

                if ($reader->nodeType === XMLReader::ELEMENT && $reader->localName === 'si') {
                    $strings[] = $this->readRichText($reader, 'si', $limits, $deadline);

                    if (count($strings) > $limits->maxRows * $limits->maxColumns) {
                        throw new ImportFailure('too_complex', params: ['max' => $limits->maxRows * $limits->maxColumns]);
                    }
                }
            }
        } finally {
            $reader->close();
        }

        return $strings;
    }

    /**
     * @param  array<int, string>  $styles
     * @param  list<string>  $shared
     * @param  int  $cellBudget  cells all sheets may still keep; this sheet's kept cells are taken from it
     * @return array{rows: list<array{row: int, cells: list<Cell>}>, merges: list<array{0: int, 1: int, 2: int, 3: int}>, blank: int}
     */
    private function readSheet(
        string $xml,
        ImportLimits $limits,
        Deadline $deadline,
        bool $date1904,
        array $styles,
        array $shared,
        int &$cellBudget,
    ): array {
        $reader = $this->openXml($xml);
        $rows = [];
        $merges = [];
        $blank = 0;
        $dataRows = 0;

        try {
            while ($reader->read()) {
                $deadline->check();

                if ($reader->nodeType !== XMLReader::ELEMENT) {
                    continue;
                }

                if ($reader->localName === 'mergeCell') {
                    $merge = $this->parseMerge((string) $this->attr($reader, 'ref'));

                    if ($merge !== null) {
                        $merges[] = $merge;

                        if (count($merges) > $limits->maxMergedRanges) {
                            throw new ImportFailure('too_complex', params: ['max' => $limits->maxMergedRanges]);
                        }
                    }

                    continue;
                }

                if ($reader->localName !== 'row') {
                    continue;
                }

                $rowNumber = (int) ($this->attr($reader, 'r') ?? '0');
                $cells = $reader->isEmptyElement ? [] : $this->readRowCells($reader, $limits, $deadline, $date1904, $styles, $shared);

                if ($rowNumber <= 0) {
                    $rowNumber = count($rows) + $blank + 1;
                }

                $meaningful = false;

                foreach ($cells as $cell) {
                    if (! $cell->isBlank()) {
                        $meaningful = true;
                        break;
                    }
                }

                if (! $meaningful) {
                    $blank++;

                    continue;
                }

                $dataRows++;

                if ($dataRows > $limits->maxRows) {
                    throw new ImportFailure('too_many_rows', params: ['max' => $limits->maxRows]);
                }

                $cellBudget -= count($cells);

                if ($cellBudget < 0) {
                    throw new ImportFailure('too_complex', params: ['max' => $limits->maxRows * $limits->maxColumns]);
                }

                $rows[] = ['row' => $rowNumber, 'cells' => $cells];
            }
        } finally {
            $reader->close();
        }

        return ['rows' => $rows, 'merges' => $merges, 'blank' => $blank];
    }

    /**
     * @param  array<int, string>  $styles
     * @param  list<string>  $shared
     * @return list<Cell>
     */
    private function readRowCells(XMLReader $reader, ImportLimits $limits, Deadline $deadline, bool $date1904, array $styles, array $shared): array
    {
        $cells = [];
        $depth = $reader->depth;
        $column = 0;

        while ($reader->read()) {
            $deadline->check();

            if ($reader->nodeType === XMLReader::END_ELEMENT && $reader->depth === $depth && $reader->localName === 'row') {
                break;
            }

            if ($reader->nodeType === XMLReader::ELEMENT && $reader->localName === 'c' && $reader->depth === $depth + 1) {
                // A row holds at most maxColumns cells, whatever columns they claim.
                if (count($cells) >= $limits->maxColumns) {
                    throw new ImportFailure('too_many_columns', params: ['max' => $limits->maxColumns]);
                }

                $cell = $this->readCell($reader, $limits, $deadline, $date1904, $styles, $shared, $column + 1);
                $column = $cell->column;
                $cells[] = $cell;
            }
        }

        return $cells;
    }

    /**
     * @param  array<int, string>  $styles
     * @param  list<string>  $shared
     */
    private function readCell(XMLReader $reader, ImportLimits $limits, Deadline $deadline, bool $date1904, array $styles, array $shared, int $nextColumn): Cell
    {
        $ref = (string) $this->attr($reader, 'r');
        $type = $this->attr($reader, 't') ?? 'n';
        $styleIndex = $this->attr($reader, 's');
        $column = $this->columnIndex($ref);

        // A cell without a reference follows the previous one, as Excel reads it.
        if ($column < 1) {
            $column = $nextColumn;
        }

        if ($column > $limits->maxColumns) {
            throw new ImportFailure('too_many_columns', params: ['max' => $limits->maxColumns]);
        }

        $formula = null;
        $value = null;
        $inline = null;

        if (! $reader->isEmptyElement) {
            $depth = $reader->depth;

            while ($reader->read()) {
                $deadline->check();

                if ($reader->nodeType === XMLReader::END_ELEMENT && $reader->depth === $depth && $reader->localName === 'c') {
                    break;
                }

                if ($reader->nodeType !== XMLReader::ELEMENT || $reader->depth !== $depth + 1) {
                    continue;
                }

                if ($reader->localName === 'f') {
                    $formula = $this->readInnerText($reader, $limits);
                } elseif ($reader->localName === 'v') {
                    $value = $this->readInnerText($reader, $limits);
                } elseif ($reader->localName === 'is') {
                    $inline = $this->readRichText($reader, 'is', $limits, $deadline);
                }
            }
        }

        if ($formula !== null && ($value === null || $value === '') && ($inline === null || $inline === '')) {
            return new Cell($column, 'formula', TextSanitizer::excerpt($formula, 120));
        }

        $format = 'general';

        if ($styleIndex !== null && isset($styles[(int) $styleIndex])) {
            $format = $styles[(int) $styleIndex];
        }

        return match ($type) {
            'b' => new Cell($column, 'bool', $value === '1' ? 'TRUE' : 'FALSE'),
            'e' => new Cell($column, 'error', $value ?? '#ERROR'),
            's' => $this->sharedCell($column, $value, $shared),
            'inlineStr' => new Cell($column, 'string', TextSanitizer::excerpt((string) $inline), $inline ?? ''),
            'str' => new Cell($column, 'string', TextSanitizer::excerpt((string) $value), $value ?? ''),
            default => $this->numberCell($column, $value, $format, $date1904),
        };
    }

    /**
     * @param  list<string>  $shared
     */
    private function sharedCell(int $column, ?string $value, array $shared): Cell
    {
        if ($value === null || preg_match('/^\d+$/', $value) !== 1) {
            return new Cell($column, 'unexpected', TextSanitizer::excerpt((string) $value));
        }

        $index = (int) $value;
        $text = $shared[$index] ?? null;

        if ($text === null) {
            return new Cell($column, 'unexpected', $value);
        }

        return new Cell($column, 'string', TextSanitizer::excerpt($text), $text);
    }

    private function numberCell(int $column, ?string $value, string $format, bool $date1904): Cell
    {
        if ($value === null || trim($value) === '') {
            return new Cell($column, 'blank', '');
        }

        $parsed = $this->parseNumber(trim($value));

        if ($parsed['invalid']) {
            return new Cell($column, 'unexpected', TextSanitizer::excerpt($value));
        }

        if ($parsed['precisionLost']) {
            return new Cell($column, 'number', TextSanitizer::excerpt($value), null, null, null, false, true);
        }

        if ($format === 'time') {
            return new Cell($column, 'unexpected', TextSanitizer::excerpt($value));
        }

        if ($format === 'date') {
            $serial = (int) floor((float) $parsed['canonical']);

            if (ExcelDate::looksLikeFormatMistake($serial, $date1904)) {
                return new Cell($column, 'number', (string) $serial, null, (string) $serial, null, true);
            }

            $date = ExcelDate::toDate($serial, $date1904);

            if ($date === null) {
                return new Cell($column, 'error', (string) $serial);
            }

            return new Cell($column, 'date', $date, null, $parsed['canonical'], $date);
        }

        return new Cell($column, 'number', (string) $parsed['canonical'], null, $parsed['canonical']);
    }

    /**
     * @return array{canonical: ?string, precisionLost: bool, invalid: bool}
     */
    private function parseNumber(string $raw): array
    {
        if (preg_match('/^[+-]?\d+$/', $raw) === 1) {
            return $this->integerString($raw);
        }

        if (preg_match('/^([+-]?)(\d+)(?:\.(\d+))?[eE]([+-]?\d+)$/', $raw, $match) === 1) {
            $fraction = $match[3];
            $digits = ltrim($match[2].$fraction, '0');
            $significant = strlen($digits === '' ? '0' : $digits);

            if ($significant > 15) {
                return ['canonical' => null, 'precisionLost' => true, 'invalid' => false];
            }

            $exponent = (int) $match[4] - strlen($fraction);

            if ($exponent < 0) {
                $canonical = $this->signed($match[1], $this->trimDecimal($match[2], $fraction, -$exponent));

                return ['canonical' => $canonical, 'precisionLost' => false, 'invalid' => $canonical === null];
            }

            $canonical = $this->signed($match[1], ltrim($match[2].$fraction.str_repeat('0', $exponent), '0') ?: '0');

            return ['canonical' => $canonical, 'precisionLost' => false, 'invalid' => false];
        }

        if (preg_match('/^([+-]?)(\d+)\.(\d+)$/', $raw, $match) === 1) {
            $digits = ltrim($match[2].$match[3], '0');

            if (strlen($digits === '' ? '0' : $digits) > 15) {
                return ['canonical' => null, 'precisionLost' => true, 'invalid' => false];
            }

            $fraction = rtrim($match[3], '0');
            $whole = ltrim($match[2], '0') ?: '0';
            $canonical = $fraction === '' ? $this->signed($match[1], $whole) : $this->signed($match[1], $whole.'.'.$fraction);

            return ['canonical' => $canonical, 'precisionLost' => false, 'invalid' => false];
        }

        return ['canonical' => null, 'precisionLost' => false, 'invalid' => true];
    }

    /**
     * @return array{canonical: ?string, precisionLost: bool, invalid: bool}
     */
    private function integerString(string $raw): array
    {
        $negative = str_starts_with($raw, '-');
        $digits = ltrim($raw, '+-');
        $significant = ltrim($digits, '0');

        if (strlen($significant === '' ? '0' : $significant) > 15) {
            return ['canonical' => null, 'precisionLost' => true, 'invalid' => false];
        }

        $canonical = $significant === '' ? '0' : $significant;

        if ($negative && $canonical !== '0') {
            $canonical = '-'.$canonical;
        }

        return ['canonical' => $canonical, 'precisionLost' => false, 'invalid' => false];
    }

    private function signed(string $sign, string $number): ?string
    {
        if ($number === '') {
            return null;
        }

        if ($sign === '-' && $number !== '0') {
            return '-'.$number;
        }

        return $number;
    }

    private function trimDecimal(string $whole, string $fraction, int $places): ?string
    {
        $digits = $whole.$fraction;

        if ($places > strlen($digits)) {
            return null;
        }

        $point = strlen($digits) - $places;
        $left = ltrim(substr($digits, 0, $point), '0') ?: '0';
        $right = rtrim(substr($digits, $point), '0');

        return $right === '' ? $left : $left.'.'.$right;
    }

    private function readRichText(XMLReader $reader, string $endName, ImportLimits $limits, Deadline $deadline): string
    {
        if ($reader->isEmptyElement) {
            return '';
        }

        $depth = $reader->depth;
        $text = '';

        while ($reader->read()) {
            $deadline->check();

            if ($reader->nodeType === XMLReader::END_ELEMENT && $reader->depth === $depth && $reader->localName === $endName) {
                break;
            }

            if ($reader->nodeType === XMLReader::ELEMENT && $reader->localName === 't') {
                $text .= $this->readInnerText($reader, $limits);
                $this->assertCellLength($text, $limits);
            }
        }

        return $this->decodeExcelEscapes($text);
    }

    private function readInnerText(XMLReader $reader, ImportLimits $limits): string
    {
        if ($reader->isEmptyElement) {
            return '';
        }

        $text = $reader->readString();
        $this->assertCellLength($text, $limits);

        return $this->decodeExcelEscapes($text);
    }

    /**
     * The limit is in characters: 1,500 Arabic letters are 3,000 bytes and still fit.
     */
    private function assertCellLength(string $text, ImportLimits $limits): void
    {
        if (strlen($text) > $limits->maxCellChars && mb_strlen($text, 'UTF-8') > $limits->maxCellChars) {
            throw new ImportFailure('cell_too_long', params: ['max' => $limits->maxCellChars]);
        }
    }

    private function decodeExcelEscapes(string $value): string
    {
        return preg_replace_callback('/_x([0-9A-Fa-f]{4})_/', static function (array $match): string {
            $code = hexdec($match[1]);

            if ($code < 0x20 || $code === 0x7F) {
                return '';
            }

            return mb_chr($code) ?: '';
        }, $value) ?? $value;
    }

    private function openXml(string $xml): XMLReader
    {
        if (preg_match('/<!DOCTYPE|<!ENTITY/i', $xml) === 1) {
            throw new ImportFailure('xml_doctype', hostile: true);
        }

        $reader = new XMLReader;

        if ($reader->XML($xml, null, LIBXML_NONET | LIBXML_NOERROR | LIBXML_NOWARNING) !== true) {
            throw new ImportFailure('damaged');
        }

        return $reader;
    }

    private function attr(XMLReader $reader, string $local): ?string
    {
        $direct = $reader->getAttribute($local);

        if (is_string($direct)) {
            return $direct;
        }

        if (! $reader->moveToFirstAttribute()) {
            return null;
        }

        $found = null;

        do {
            if ($reader->localName === $local) {
                $found = $reader->value;
                break;
            }
        } while ($reader->moveToNextAttribute());

        $reader->moveToElement();

        return $found;
    }

    private function columnIndex(string $ref): int
    {
        if (preg_match('/^([A-Z]+)/i', $ref, $match) !== 1) {
            return 0;
        }

        $number = 0;

        foreach (str_split(strtoupper($match[1])) as $letter) {
            $number = $number * 26 + (ord($letter) - 64);
        }

        return $number;
    }

    /**
     * @return array{0: int, 1: int, 2: int, 3: int}|null
     */
    private function parseMerge(string $ref): ?array
    {
        if (preg_match('/^([A-Z]+)(\d+):([A-Z]+)(\d+)$/i', $ref, $match) !== 1) {
            return null;
        }

        return [
            $this->columnIndex($match[1]),
            (int) $match[2],
            $this->columnIndex($match[3]),
            (int) $match[4],
        ];
    }

    private function relsPath(string $part): string
    {
        $directory = dirname($part);
        $file = basename($part);
        $prefix = ($directory === '.' || $directory === '') ? '_rels' : $directory.'/_rels';

        return $prefix.'/'.$file.'.rels';
    }

    private function resolvePath(string $basePart, string $target): string
    {
        $target = str_replace('\\', '/', trim($target));
        $target = preg_replace('/[?#].*$/', '', $target) ?? $target;

        if (str_starts_with($target, '/')) {
            $path = ltrim($target, '/');
        } else {
            $directory = str_contains($basePart, '/') ? dirname($basePart) : '';
            $path = ($directory === '' || $directory === '.') ? $target : $directory.'/'.$target;
        }

        $parts = [];

        foreach (explode('/', $path) as $part) {
            if ($part === '' || $part === '.') {
                continue;
            }

            if ($part === '..') {
                array_pop($parts);

                continue;
            }

            $parts[] = $part;
        }

        return implode('/', $parts);
    }
}
