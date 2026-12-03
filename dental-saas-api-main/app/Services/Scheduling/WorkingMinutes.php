<?php

namespace App\Services\Scheduling;

use Illuminate\Support\Carbon;

/**
 * Adds clinic working minutes, skipping closed days, closures, and breaks.
 * An empty closure and break list matches today's hours.
 */
final class WorkingMinutes
{
    /**
     * @param  array<string, array{is_open: bool, open: string, close: string}>  $schedule
     * @param  list<array{starts_on: string, ends_on: string}>  $closures
     * @param  list<array{weekday: string, start: string, end: string}>  $breaks
     */
    public function add(Carbon $startUtc, int $minutes, array $schedule, string $timezone, array $closures = [], array $breaks = []): Carbon
    {
        $cursor = $startUtc->copy()->timezone($timezone);
        $remaining = max(0, $minutes);
        $guard = 0;

        while ($remaining > 0 && $guard < 400) {
            $guard++;
            $day = strtolower($cursor->englishDayOfWeek);
            $date = $cursor->toDateString();
            $hours = $schedule[$day] ?? null;

            if ($hours === null || ! $hours['is_open'] || $this->isClosedDate($date, $closures)) {
                $cursor = $cursor->copy()->addDay()->startOfDay();

                continue;
            }

            $open = $this->at($cursor, $hours['open']);
            $close = $this->at($cursor, $hours['close']);
            if ($cursor->lt($open)) {
                $cursor = $open->copy();
            }
            if ($cursor->gte($close)) {
                $cursor = $cursor->copy()->addDay()->startOfDay();

                continue;
            }

            $blockEnd = $close->copy();
            foreach ($this->breaksFor($day, $breaks) as $break) {
                $breakStart = $this->at($cursor, $break['start']);
                $breakEnd = $this->at($cursor, $break['end']);
                if ($cursor->gte($breakStart) && $cursor->lt($breakEnd)) {
                    $cursor = $breakEnd->copy();
                }
                if ($cursor->lt($breakStart) && $breakStart->lt($blockEnd)) {
                    $blockEnd = $breakStart;
                }
            }

            if ($cursor->gte($close)) {
                $cursor = $cursor->copy()->addDay()->startOfDay();

                continue;
            }

            $available = (int) floor(($blockEnd->getTimestamp() - $cursor->getTimestamp()) / 60);
            if ($available <= 0) {
                $cursor = $blockEnd->copy();

                continue;
            }

            $take = min($remaining, $available);
            $cursor = $cursor->copy()->addMinutes($take);
            $remaining -= $take;
        }

        return $cursor->utc();
    }

    /**
     * @param  list<array{starts_on: string, ends_on: string}>  $closures
     */
    private function isClosedDate(string $date, array $closures): bool
    {
        foreach ($closures as $closure) {
            if ($date >= $closure['starts_on'] && $date <= $closure['ends_on']) {
                return true;
            }
        }

        return false;
    }

    /**
     * @param  list<array{weekday: string, start: string, end: string}>  $breaks
     * @return list<array{weekday: string, start: string, end: string}>
     */
    private function breaksFor(string $day, array $breaks): array
    {
        return array_values(array_filter(
            $breaks,
            fn (array $break): bool => $break['weekday'] === $day
        ));
    }

    private function at(Carbon $day, string $time): Carbon
    {
        [$hour, $minute] = array_pad(explode(':', $time), 2, '0');

        return $day->copy()->setTime((int) $hour, (int) $minute, 0);
    }
}
