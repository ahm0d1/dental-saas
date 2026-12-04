<?php

namespace App\Services\Scheduling;

use App\Support\SchemaColumns;
use Illuminate\Support\Carbon;
use Illuminate\Support\Facades\DB;

/**
 * Clinic closures (date ranges) and weekly breaks. The portal calendar, the portal booking
 * checks and the working-minutes clock all read them from here, so they agree on when the
 * clinic is shut.
 */
class ClinicDowntime
{
    /**
     * @return list<array{starts_on: string, ends_on: string}>
     */
    public function closures(string $tenantId): array
    {
        if (! SchemaColumns::has('clinic_closures', 'id')) {
            return [];
        }

        return DB::table('clinic_closures')
            ->where('tenant_id', $tenantId)
            ->get(['starts_on', 'ends_on'])
            ->map(fn ($row): array => [
                'starts_on' => (string) $row->starts_on,
                'ends_on' => (string) $row->ends_on,
            ])
            ->all();
    }

    /**
     * @return list<array{weekday: string, start: string, end: string}>
     */
    public function breaks(string $tenantId): array
    {
        if (! SchemaColumns::has('clinic_breaks', 'id')) {
            return [];
        }

        return DB::table('clinic_breaks')
            ->where('tenant_id', $tenantId)
            ->get(['weekday', 'start_time', 'end_time'])
            ->map(fn ($row): array => [
                'weekday' => (string) $row->weekday,
                'start' => (string) $row->start_time,
                'end' => (string) $row->end_time,
            ])
            ->all();
    }

    /**
     * True when the local date (Y-m-d) falls inside a closure.
     *
     * @param  list<array{starts_on: string, ends_on: string}>  $closures
     */
    public function dateClosed(string $date, array $closures): bool
    {
        foreach ($closures as $closure) {
            if ($date >= $closure['starts_on'] && $date <= $closure['ends_on']) {
                return true;
            }
        }

        return false;
    }

    /**
     * True when [start, start + minutes) overlaps a break on that weekday. $localStart is in clinic time.
     *
     * @param  list<array{weekday: string, start: string, end: string}>  $breaks
     */
    public function hitsBreak(Carbon $localStart, int $minutes, array $breaks): bool
    {
        $day = strtolower($localStart->englishDayOfWeek);
        $end = $localStart->copy()->addMinutes($minutes);

        foreach ($breaks as $break) {
            if ($break['weekday'] !== $day) {
                continue;
            }

            $breakStart = $this->at($localStart, substr($break['start'], 0, 5));
            $breakEnd = $this->at($localStart, substr($break['end'], 0, 5));

            if ($localStart->lt($breakEnd) && $end->gt($breakStart)) {
                return true;
            }
        }

        return false;
    }

    private function at(Carbon $day, string $time): Carbon
    {
        [$hour, $minute] = array_pad(explode(':', $time), 2, '0');

        return $day->copy()->setTime((int) $hour, (int) $minute, 0);
    }
}
