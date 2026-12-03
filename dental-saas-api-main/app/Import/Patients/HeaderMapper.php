<?php

declare(strict_types=1);

namespace App\Import\Patients;

use App\Import\TextSanitizer;
use App\Import\Xlsx\Cell;

final class HeaderMapper
{
    /**
     * @return array<string, string> normalized header => field
     */
    public static function synonyms(): array
    {
        $groups = [
            'name' => ['name', 'full name', 'fullname', 'user name', 'username', 'patient name', 'الاسم', 'اسم', 'الاسم بالكامل', 'الاسم الكامل', 'اسم المريض', 'الاسم الثلاثي'],
            'phone' => ['phone', 'mobile', 'tel', 'telephone', 'cell', 'phone number', 'mobile number', 'cell phone', 'رقم الهاتف', 'الهاتف', 'هاتف', 'موبايل', 'الموبايل', 'رقم الموبايل', 'تليفون', 'التليفون', 'جوال', 'رقم الجوال'],
            'address' => ['address', 'location', 'العنوان', 'عنوان'],
            'age' => ['age', 'years', 'age years', 'age dob', 'العمر', 'عمر', 'السن', 'سن'],
            'dob' => ['dob', 'date of birth', 'birth date', 'birthdate', 'birthday', 'تاريخ الميلاد', 'تاريخ الولادة', 'الميلاد'],
            'gender' => ['gender', 'sex', 'جنس', 'الجنس', 'النوع', 'نوع'],
        ];
        $map = [];

        foreach ($groups as $field => $names) {
            foreach ($names as $name) {
                $map[TextSanitizer::normalizeHeader($name)] = $field;
            }
        }

        return $map;
    }

    /**
     * @param  list<Cell>  $cells
     */
    public function match(array $cells): HeaderMatch
    {
        $synonyms = self::synonyms();
        $fields = [];
        $labels = [];
        $ignored = [];
        $duplicates = [];

        foreach ($cells as $cell) {
            if ($cell->isBlank()) {
                continue;
            }

            $label = TextSanitizer::excerpt($cell->display(), 80);
            $normalized = TextSanitizer::normalizeHeader($cell->display());
            $field = $synonyms[$normalized] ?? null;

            if ($field === null) {
                if ($label !== '') {
                    $ignored[] = $label;
                }

                continue;
            }

            if (isset($labels[$field])) {
                $duplicates[] = $field;

                continue;
            }

            $fields[$cell->column] = $field;
            $labels[$field] = $label;
        }

        return new HeaderMatch($fields, $labels, $ignored, $duplicates, count($fields));
    }
}
