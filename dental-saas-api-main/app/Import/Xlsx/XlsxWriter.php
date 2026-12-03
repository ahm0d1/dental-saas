<?php

declare(strict_types=1);

namespace App\Import\Xlsx;

use App\Import\TextSanitizer;

/**
 * Minimal .xlsx (stored ZIP, inline strings) for the template and the error report.
 */
final class XlsxWriter
{
    /**
     * @param  list<list<string>>  $rows
     * @param  list<list<string>>  $extraRows
     */
    public static function workbook(
        string $sheetName,
        array $rows,
        bool $neutralize = false,
        ?string $extraSheet = null,
        array $extraRows = [],
    ): string {
        $files = [
            '[Content_Types].xml' => self::contentTypes($extraSheet !== null),
            '_rels/.rels' => self::rootRels(),
            'docProps/core.xml' => self::core(),
            'xl/workbook.xml' => self::workbookXml($sheetName, $extraSheet),
            'xl/_rels/workbook.xml.rels' => self::workbookRels($extraSheet !== null),
            'xl/styles.xml' => self::styles(),
            'xl/worksheets/sheet1.xml' => self::sheetXml($rows, $neutralize),
        ];

        if ($extraSheet !== null) {
            $files['xl/worksheets/sheet2.xml'] = self::sheetXml($extraRows, false);
        }

        return StoredZip::create($files);
    }

    /**
     * @param  list<list<string>>  $rows
     */
    private static function sheetXml(array $rows, bool $neutralize): string
    {
        $xml = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>'
            .'<worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main"><sheetData>';
        $rowNumber = 1;

        foreach ($rows as $row) {
            $xml .= '<row r="'.$rowNumber.'">';
            $column = 1;

            foreach ($row as $value) {
                $text = $neutralize ? TextSanitizer::neutralizeSpreadsheet($value) : $value;
                $escaped = htmlspecialchars($text, ENT_XML1 | ENT_QUOTES, 'UTF-8');
                $xml .= '<c r="'.self::column($column).$rowNumber.'" t="inlineStr"><is><t xml:space="preserve">'.$escaped.'</t></is></c>';
                $column++;
            }

            $xml .= '</row>';
            $rowNumber++;
        }

        return $xml.'</sheetData></worksheet>';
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

    private static function contentTypes(bool $secondSheet): string
    {
        $xml = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>'
            .'<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types">'
            .'<Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/>'
            .'<Default Extension="xml" ContentType="application/xml"/>'
            .'<Override PartName="/docProps/core.xml" ContentType="application/vnd.openxmlformats-package.core-properties+xml"/>'
            .'<Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/>'
            .'<Override PartName="/xl/worksheets/sheet1.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/>';

        if ($secondSheet) {
            $xml .= '<Override PartName="/xl/worksheets/sheet2.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/>';
        }

        return $xml.'<Override PartName="/xl/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.styles+xml"/>'
            .'</Types>';
    }

    private static function rootRels(): string
    {
        return '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>'
            .'<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">'
            .'<Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="xl/workbook.xml"/>'
            .'<Relationship Id="rId2" Type="http://schemas.openxmlformats.org/package/2006/relationships/metadata/core-properties" Target="docProps/core.xml"/>'
            .'</Relationships>';
    }

    private static function workbookRels(bool $secondSheet): string
    {
        $xml = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>'
            .'<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">'
            .'<Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet1.xml"/>';

        if ($secondSheet) {
            $xml .= '<Relationship Id="rId2" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet2.xml"/>';
            $xml .= '<Relationship Id="rId3" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/styles" Target="styles.xml"/>';
        } else {
            $xml .= '<Relationship Id="rId2" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/styles" Target="styles.xml"/>';
        }

        return $xml.'</Relationships>';
    }

    private static function workbookXml(string $first, ?string $second): string
    {
        $first = htmlspecialchars($first, ENT_XML1 | ENT_QUOTES, 'UTF-8');
        $xml = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>'
            .'<workbook xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships">'
            .'<sheets><sheet name="'.$first.'" sheetId="1" r:id="rId1"/>';

        if ($second !== null) {
            $second = htmlspecialchars($second, ENT_XML1 | ENT_QUOTES, 'UTF-8');
            $xml .= '<sheet name="'.$second.'" sheetId="2" r:id="rId2"/>';
        }

        return $xml.'</sheets></workbook>';
    }

    private static function styles(): string
    {
        return '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>'
            .'<styleSheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main">'
            .'<cellXfs count="1"><xf numFmtId="0"/></cellXfs></styleSheet>';
    }

    private static function core(): string
    {
        return '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>'
            .'<cp:coreProperties xmlns:cp="http://schemas.openxmlformats.org/package/2006/metadata/core-properties" '
            .'xmlns:dc="http://purl.org/dc/elements/1.1/">'
            .'<dc:title>Patients</dc:title><dc:creator>clinic</dc:creator>'
            .'</cp:coreProperties>';
    }
}
