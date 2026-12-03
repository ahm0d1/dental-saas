<?php

declare(strict_types=1);

namespace Tests\Support;

use App\Import\Xlsx\StoredZip;

/**
 * Builds tiny .xlsx files in memory. Nothing here is committed as a binary.
 */
final class XlsxFactory
{
    /**
     * @param  list<list<string|array<string, string>>>  $rows
     * @param  array<string, mixed>  $options
     */
    public static function make(array $rows, array $options = []): string
    {
        $sheetName = (string) ($options['sheet'] ?? 'Users');
        $date1904 = (bool) ($options['date1904'] ?? false);
        $dimension = $options['dimension'] ?? null;
        $extraSheets = $options['extra_sheets'] ?? [];
        $extraParts = $options['extra_parts'] ?? [];
        $merges = $options['merges'] ?? [];

        $sheetXml = self::sheet($rows, is_string($dimension) ? $dimension : null, $merges);
        $files = [
            '[Content_Types].xml' => self::contentTypes($extraSheets, $extraParts),
            '_rels/.rels' => '<?xml version="1.0" encoding="UTF-8"?>'
                .'<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">'
                .'<Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="xl/workbook.xml"/>'
                .'</Relationships>',
            'xl/workbook.xml' => self::workbook($sheetName, $date1904, $extraSheets),
            'xl/_rels/workbook.xml.rels' => self::workbookRels($extraSheets),
            'xl/styles.xml' => self::styles(),
            'xl/worksheets/sheet1.xml' => $sheetXml,
            'docProps/core.xml' => '<?xml version="1.0" encoding="UTF-8"?><core><title>Patients</title></core>',
        ];

        $sheetIndex = 2;

        foreach ($extraSheets as $name => $sheetRows) {
            $files['xl/worksheets/sheet'.$sheetIndex.'.xml'] = self::sheet($sheetRows, null, []);
            $sheetIndex++;
        }

        foreach ($extraParts as $name => $contents) {
            $files[$name] = $contents;
        }

        if (($options['deflate'] ?? false) === true && class_exists(\ZipArchive::class)) {
            return self::deflated($files);
        }

        return StoredZip::create($files);
    }

    /**
     * @param  list<list<string|array<string, string>>>  $rows
     * @param  list<string>  $merges
     */
    private static function sheet(array $rows, ?string $dimension, array $merges): string
    {
        $xml = '<?xml version="1.0" encoding="UTF-8"?>'
            .'<worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main">';

        if ($dimension !== null) {
            $xml .= '<dimension ref="'.htmlspecialchars($dimension, ENT_XML1).'"/>';
        }

        $xml .= '<sheetData>';
        $rowNumber = 1;

        foreach ($rows as $row) {
            $explicit = null;

            if (isset($row['#row']) && is_string($row['#row'])) {
                $explicit = (int) $row['#row'];
                unset($row['#row']);
            }

            $number = $explicit ?? $rowNumber;
            $xml .= '<row r="'.$number.'">';
            $column = 1;

            foreach ($row as $value) {
                $xml .= self::cell(self::column($column).$number, $value);
                $column++;
            }

            $xml .= '</row>';
            $rowNumber = $number + 1;
        }

        $xml .= '</sheetData>';

        if ($merges !== []) {
            $xml .= '<mergeCells count="'.count($merges).'">';

            foreach ($merges as $ref) {
                $xml .= '<mergeCell ref="'.htmlspecialchars($ref, ENT_XML1).'"/>';
            }

            $xml .= '</mergeCells>';
        }

        return $xml.'</worksheet>';
    }

    private static function cell(string $ref, string|array $value): string
    {
        if (is_string($value)) {
            $escaped = htmlspecialchars($value, ENT_XML1 | ENT_QUOTES, 'UTF-8');

            return '<c r="'.$ref.'" t="inlineStr"><is><t xml:space="preserve">'.$escaped.'</t></is></c>';
        }

        if (isset($value['formula'])) {
            $formula = htmlspecialchars($value['formula'], ENT_XML1);
            $cached = isset($value['cached'])
                ? '<v>'.htmlspecialchars($value['cached'], ENT_XML1).'</v>'
                : '';

            return '<c r="'.$ref.'"><f>'.$formula.'</f>'.$cached.'</c>';
        }

        if (isset($value['error'])) {
            return '<c r="'.$ref.'" t="e"><v>'.htmlspecialchars($value['error'], ENT_XML1).'</v></c>';
        }

        if (isset($value['bool'])) {
            return '<c r="'.$ref.'" t="b"><v>'.($value['bool'] === '1' ? '1' : '0').'</v></c>';
        }

        $style = isset($value['style']) ? ' s="'.(int) $value['style'].'"' : '';
        $number = htmlspecialchars((string) ($value['n'] ?? ''), ENT_XML1);

        return '<c r="'.$ref.'"'.$style.'><v>'.$number.'</v></c>';
    }

    /**
     * @param  array<string, list<list<string|array<string, string>>>>  $extraSheets
     */
    private static function workbook(string $first, bool $date1904, array $extraSheets): string
    {
        $xml = '<?xml version="1.0" encoding="UTF-8"?>'
            .'<workbook xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships">'
            .'<workbookPr date1904="'.($date1904 ? '1' : '0').'"/>'
            .'<sheets>';
        $xml .= '<sheet name="'.htmlspecialchars($first, ENT_XML1).'" sheetId="1" r:id="rId1"/>';
        $index = 2;

        foreach (array_keys($extraSheets) as $name) {
            $xml .= '<sheet name="'.htmlspecialchars((string) $name, ENT_XML1).'" sheetId="'.$index.'" r:id="rId'.$index.'"/>';
            $index++;
        }

        return $xml.'</sheets></workbook>';
    }

    /**
     * @param  array<string, list<list<string|array<string, string>>>>  $extraSheets
     */
    private static function workbookRels(array $extraSheets): string
    {
        $xml = '<?xml version="1.0" encoding="UTF-8"?>'
            .'<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">';
        $count = 1 + count($extraSheets);
        $xml .= '<Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet1.xml"/>';

        for ($index = 2; $index <= $count; $index++) {
            $xml .= '<Relationship Id="rId'.$index.'" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet'.$index.'.xml"/>';
        }

        $styleId = $count + 1;
        $xml .= '<Relationship Id="rId'.$styleId.'" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/styles" Target="styles.xml"/>';

        return $xml.'</Relationships>';
    }

    /**
     * @param  array<string, list<list<string|array<string, string>>>>  $extraSheets
     * @param  array<string, string>  $extraParts
     */
    private static function contentTypes(array $extraSheets, array $extraParts): string
    {
        $xml = '<?xml version="1.0" encoding="UTF-8"?>'
            .'<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types">'
            .'<Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/>'
            .'<Default Extension="xml" ContentType="application/xml"/>'
            .'<Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/>'
            .'<Override PartName="/xl/worksheets/sheet1.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/>'
            .'<Override PartName="/xl/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.styles+xml"/>'
            .'<Override PartName="/docProps/core.xml" ContentType="application/vnd.openxmlformats-package.core-properties+xml"/>';
        $index = 2;

        foreach (array_keys($extraSheets) as $ignored) {
            $xml .= '<Override PartName="/xl/worksheets/sheet'.$index.'.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/>';
            $index++;
        }

        if (isset($extraParts['xl/vbaProject.bin'])) {
            $xml = str_replace(
                'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml',
                'application/vnd.ms-excel.sheet.macroEnabled.main+xml',
                $xml,
            );
        }

        return $xml.'</Types>';
    }

    private static function styles(): string
    {
        return '<?xml version="1.0" encoding="UTF-8"?>'
            .'<styleSheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main">'
            .'<cellXfs count="3">'
            .'<xf numFmtId="0"/>'
            .'<xf numFmtId="14"/>'
            .'<xf numFmtId="20"/>'
            .'</cellXfs></styleSheet>';
    }

    private static function column(int $index): string
    {
        $letters = '';

        while ($index > 0) {
            $index--;
            $letters = chr(65 + ($index % 26)).$letters;
            $index = intdiv($index, 26);
        }

        return $letters;
    }

    /**
     * @param  array<string, string>  $files
     */
    private static function deflated(array $files): string
    {
        $path = tempnam(sys_get_temp_dir(), 'xlsx');

        if ($path === false) {
            return StoredZip::create($files);
        }

        $zip = new \ZipArchive;
        $zip->open($path, \ZipArchive::OVERWRITE);

        foreach ($files as $name => $contents) {
            $zip->addFromString($name, $contents);
        }

        $zip->close();
        $bytes = (string) file_get_contents($path);
        unlink($path);

        return $bytes;
    }
}
