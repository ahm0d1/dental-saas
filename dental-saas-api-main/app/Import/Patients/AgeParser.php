<?php

declare(strict_types=1);

namespace App\Import\Patients;

use App\Import\ImportLimits;
use App\Import\TextSanitizer;
use App\Import\Xlsx\Cell;

/**
 * One age/DOB cell. A real Excel date (number format, not the size of the number) is a
 * date of birth. A plain number is completed years. Text is tried as years, then as a date.
 * Ambiguous numeric dates are not guessed here; the sheet parser chooses the order.
 */
final class AgeParser
{
    /** @var array<string, int> */
    private const MONTHS = [
        'jan' => 1, 'january' => 1,
        'feb' => 2, 'february' => 2,
        'mar' => 3, 'march' => 3,
        'apr' => 4, 'april' => 4,
        'may' => 5,
        'jun' => 6, 'june' => 6,
        'jul' => 7, 'july' => 7,
        'aug' => 8, 'august' => 8,
        'sep' => 9, 'sept' => 9, 'september' => 9,
        'oct' => 10, 'october' => 10,
        'nov' => 11, 'november' => 11,
        'dec' => 12, 'december' => 12,
        'يناير' => 1, 'فبراير' => 2, 'مارس' => 3, 'ابريل' => 4, 'أبريل' => 4,
        'مايو' => 5, 'يونيو' => 6, 'يوليو' => 7, 'اغسطس' => 8, 'أغسطس' => 8,
        'سبتمبر' => 9, 'اكتوبر' => 10, 'أكتوبر' => 10, 'نوفمبر' => 11, 'ديسمبر' => 12,
    ];

    public function __construct(private readonly ImportLimits $limits) {}

    /**
     * dmy, mdy, or none. Only numeric text dates contribute. A cell that is
     * impossible either way (13/13) does not vote.
     */
    public function evidence(Cell $cell): string
    {
        if ($cell->kind !== 'string' || $cell->isBlank()) {
            return 'none';
        }

        $text = $this->prepareText((string) $cell->text);
        $parts = $this->numericParts($text);

        if ($parts === null) {
            return 'none';
        }

        [$first, $second] = $parts;

        if ($first > 12 && $second > 12) {
            return 'none';
        }

        if ($first > 12) {
            return 'dmy';
        }

        if ($second > 12) {
            return 'mdy';
        }

        return 'ambiguous';
    }

    public function parse(Cell $cell, string $dateOrder, string $today): AgeValue
    {
        if ($cell->isBlank()) {
            return AgeValue::empty();
        }

        if ($cell->dateFormatMistake) {
            return AgeValue::error('date_format_mistake');
        }

        return match ($cell->kind) {
            'date' => $this->fromIso((string) $cell->date, $today),
            'number' => $this->fromNumber($cell),
            'string' => $this->fromText((string) $cell->text, $dateOrder, $today),
            'bool', 'unexpected' => AgeValue::error('unexpected_cell'),
            'error' => AgeValue::error('excel_error'),
            'formula' => AgeValue::error('formula_no_value'),
            default => AgeValue::error('unexpected_cell'),
        };
    }

    private function fromNumber(Cell $cell): AgeValue
    {
        if ($cell->precisionLost) {
            return AgeValue::error('age_unrecognized');
        }

        $number = (string) $cell->number;

        if (preg_match('/^(\d{1,3})\.0+$/', $number, $match) === 1) {
            return $this->years((int) $match[1]);
        }

        if ($number === '' || str_contains($number, '.')) {
            return AgeValue::error('age_fraction');
        }

        if (str_starts_with($number, '-')) {
            return AgeValue::error('age_negative');
        }

        return $this->years((int) $number);
    }

    private function fromText(string $raw, string $dateOrder, string $today): AgeValue
    {
        $text = $this->prepareText($raw);

        if ($text === '') {
            return AgeValue::empty();
        }

        if (TextSanitizer::isPlaceholder($text)) {
            return AgeValue::error('age_unrecognized');
        }

        if (preg_match('/^\d{8}$/', $text) === 1) {
            return AgeValue::error('age_ambiguous_digits');
        }

        $years = $this->yearsFromText($text);

        if ($years !== null) {
            return $years;
        }

        $iso = $this->dateFromText($text, $dateOrder, $today);

        if ($iso instanceof AgeValue) {
            return $iso;
        }

        if (is_string($iso)) {
            return $this->fromIso($iso, $today);
        }

        return AgeValue::error('age_unrecognized');
    }

    private function yearsFromText(string $text): ?AgeValue
    {
        if (preg_match('/^\d{1,3}\.\d*[1-9]\d*$/', $text) === 1) {
            return AgeValue::error('age_fraction');
        }

        if (preg_match('/^(\d{1,3})\.0+$/', $text, $match) === 1) {
            return $this->years((int) $match[1]);
        }

        if (preg_match('/^(?:age|العمر|عمر)\s*[:：]?\s*(\d{1,3})$/u', $text, $match) === 1) {
            return $this->years((int) $match[1]);
        }

        if (preg_match('/^(\d{1,3})$/', $text, $match) === 1) {
            return $this->years((int) $match[1]);
        }

        if (preg_match('/^(\d{1,3})\s*(?:years?|yrs?|سنة|سنه|سنوات|عام|اعوام|أعوام)\s+(\d{1,2})\s*(?:months?|month|شهر|شهور|اشهر|أشهر)$/u', $text, $match) === 1) {
            if ((int) $match[2] > 11) {
                return AgeValue::error('age_unrecognized');
            }

            return $this->years((int) $match[1]);
        }

        if (preg_match('/^(\d{1,3})\s*(?:-\s*)?(?:years?\s+old|year\s+old|years?|yrs?|yo|y\/o|y|سنة|سنه|سنوات|سنين|أعوام|اعوام|عام|year-old)$/u', $text, $match) === 1) {
            return $this->years((int) $match[1]);
        }

        if (preg_match('/^(\d{1,3})\s*-\s*year\s*-\s*old$/u', $text, $match) === 1) {
            return $this->years((int) $match[1]);
        }

        if (preg_match('/^\d{1,3}\s*(?:months?|month|days?|day|شهر|شهور|اشهر|أشهر|يوم|ايام|أيام)$/u', $text) === 1) {
            return AgeValue::error('age_months_only');
        }

        return null;
    }

    private function years(int $years): AgeValue
    {
        if ($years < $this->limits->minAge || $years > $this->limits->maxAge) {
            return AgeValue::error('age_range');
        }

        return AgeValue::years($years);
    }

    /**
     * @return AgeValue|string|null string is a Y-m-d, AgeValue is an error, null means not a date
     */
    private function dateFromText(string $text, string $dateOrder, string $today): AgeValue|string|null
    {
        $withoutTime = preg_replace('/(?:[tT]|\s+)\d{1,2}:\d{2}(?::\d{2})?(?:\s*[ap]m)?$/i', '', $text) ?? $text;
        $withoutTime = trim($withoutTime);

        if (preg_match('/^(\d{4})[-\/.](\d{1,2})[-\/.](\d{1,2})$/', $withoutTime, $match) === 1) {
            return $this->calendar((int) $match[1], (int) $match[2], (int) $match[3]);
        }

        $named = $this->namedDate($withoutTime, $today);

        if ($named !== null) {
            return $named;
        }

        $parts = $this->numericParts($withoutTime);

        if ($parts === null) {
            return null;
        }

        [$first, $second, $yearToken] = $parts;
        $monthDay = $this->monthAndDay($first, $second, $dateOrder);

        if ($monthDay instanceof AgeValue) {
            return $monthDay;
        }

        $year = $this->expandYear($yearToken, $monthDay[0], $monthDay[1], $today);

        if ($year instanceof AgeValue) {
            return $year;
        }

        return $this->calendar($year, $monthDay[0], $monthDay[1]);
    }

    /**
     * @return array{0: int, 1: int}|AgeValue month, day
     */
    private function monthAndDay(int $first, int $second, string $dateOrder): array|AgeValue
    {
        if ($first > 12 && $second > 12) {
            return AgeValue::error('age_invalid_date');
        }

        if ($first > 12) {
            return [$second, $first];
        }

        if ($second > 12) {
            return [$first, $second];
        }

        if ($dateOrder === 'MDY') {
            return [$first, $second];
        }

        return [$second, $first];
    }

    /**
     * @return array{0: int, 1: int, 2: int}|null
     */
    private function numericParts(string $text): ?array
    {
        if (preg_match('/^(\d{1,2})[-\/.\s](\d{1,2})[-\/.\s](\d{2}|\d{4})$/', $text, $match) !== 1) {
            return null;
        }

        return [(int) $match[1], (int) $match[2], (int) $match[3]];
    }

    /**
     * The latest century that is not in the future. A 2-digit year that would make
     * the person older than 100 is rejected so the clinic can type the century.
     */
    private function expandYear(int $token, int $month, int $day, string $today): int|AgeValue
    {
        if ($token >= 1000) {
            return $token;
        }

        if ($token > 99) {
            return AgeValue::error('age_two_digit_year');
        }

        $base = intdiv((int) substr($today, 0, 4), 100) * 100;
        $sawFuture = false;

        foreach ([$base + $token, $base - 100 + $token, $base - 200 + $token] as $year) {
            if ($year < 1900 || ! CivilDate::isValid($year, $month, $day)) {
                continue;
            }

            $iso = CivilDate::format($year, $month, $day);

            if ($iso > $today) {
                $sawFuture = true;

                continue;
            }

            if (AgeCalculator::completedYears($iso, $today) > 100) {
                return AgeValue::error('age_two_digit_year');
            }

            return $year;
        }

        return $sawFuture ? AgeValue::error('age_future') : AgeValue::error('age_invalid_date');
    }

    private function namedDate(string $text, string $today): AgeValue|string|null
    {
        $patternDayFirst = '/^(\d{1,2})(?:st|nd|rd|th)?\s+([^\s\d,]+)\s+(\d{2}|\d{4})$/u';
        $patternMonthFirst = '/^([^\s\d,]+)\s+(\d{1,2})(?:st|nd|rd|th)?,?\s+(\d{2}|\d{4})$/u';

        if (preg_match($patternDayFirst, $text, $match) === 1 && ($month = $this->monthNumber($match[2])) !== null) {
            $year = $this->expandYear((int) $match[3], $month, (int) $match[1], $today);

            return $year instanceof AgeValue ? $year : $this->calendar($year, $month, (int) $match[1]);
        }

        if (preg_match($patternMonthFirst, $text, $match) === 1 && ($month = $this->monthNumber($match[1])) !== null) {
            $year = $this->expandYear((int) $match[3], $month, (int) $match[2], $today);

            return $year instanceof AgeValue ? $year : $this->calendar($year, $month, (int) $match[2]);
        }

        return null;
    }

    private function monthNumber(string $token): ?int
    {
        $token = mb_strtolower($token);
        $token = strtr($token, ['أ' => 'ا', 'إ' => 'ا', 'آ' => 'ا', 'ى' => 'ي']);

        return self::MONTHS[$token] ?? null;
    }

    private function calendar(int $year, int $month, int $day): AgeValue|string
    {
        if ($year < 100) {
            return AgeValue::error('age_two_digit_year');
        }

        if (! CivilDate::isValid($year, $month, $day)) {
            return AgeValue::error('age_invalid_date');
        }

        return CivilDate::format($year, $month, $day);
    }

    private function fromIso(string $iso, string $today): AgeValue
    {
        $parts = CivilDate::parse($iso);

        if ($parts === null) {
            return AgeValue::error('age_invalid_date');
        }

        if ($parts[0] < 1900) {
            return AgeValue::error('age_year');
        }

        if ($iso > $today) {
            return AgeValue::error('age_future');
        }

        $age = AgeCalculator::completedYears($iso, $today);

        if ($age < $this->limits->minAge || $age > $this->limits->maxAge) {
            return AgeValue::error('age_range');
        }

        return AgeValue::dob($iso);
    }

    private function prepareText(string $raw): string
    {
        $text = TextSanitizer::foldDigits($raw);
        $text = TextSanitizer::stripInvisibles($text);
        $text = TextSanitizer::stripControls($text);
        $text = str_replace("\u{00A0}", ' ', $text);
        $text = mb_strtolower(trim($text));

        return preg_replace('/\s+/u', ' ', $text) ?? $text;
    }
}
