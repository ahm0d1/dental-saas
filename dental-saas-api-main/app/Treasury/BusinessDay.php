<?php

namespace App\Treasury;

use App\Models\CashClosing;
use App\Models\Tenant;
use App\Services\ClinicWorkingHoursService;
use App\Support\Tenancy\CurrentTenant;
use Carbon\CarbonImmutable;
use Illuminate\Validation\ValidationException;

/**
 * Treasury calendar of the current clinic: which Y-m-d day (clinic local time) a money row belongs to,
 * and which days are closed. Closing a day freezes it and every earlier day.
 */
final class BusinessDay
{
    public function __construct(
        private readonly ClinicWorkingHoursService $workingHours,
        private readonly CurrentTenant $currentTenant,
    ) {}

    public function timezone(): string
    {
        return $this->workingHours->clinicTimezone();
    }

    public function today(): string
    {
        return CarbonImmutable::now($this->timezone())->toDateString();
    }

    public function lastClosedDate(): ?string
    {
        $closing = CashClosing::query()->active()->orderByDesc('business_date')->first(['business_date']);

        return $closing?->business_date->format('Y-m-d');
    }

    public function isClosed(string $date): bool
    {
        $lastClosed = $this->lastClosedDate();

        return $lastClosed !== null && $date <= $lastClosed;
    }

    /**
     * Day new rows go to: today, or the day after the last closing when today is already closed.
     */
    public function forNewEntry(): string
    {
        $today = $this->today();
        $lastClosed = $this->lastClosedDate();

        if ($lastClosed === null || $today > $lastClosed) {
            return $today;
        }

        return $this->nextDay($lastClosed);
    }

    /**
     * Day for a row being inserted now. Waits for a closing in progress (it holds the clinic row
     * FOR UPDATE), so a row never lands on a day that was just closed.
     */
    public function forNewRow(): string
    {
        $this->lockClinic(exclusive: false);

        return $this->forNewEntry();
    }

    /**
     * @throws ValidationException when $date is closed
     */
    public function assertOpen(string $date): void
    {
        $this->lockClinic(exclusive: false);

        if ($this->isClosed($date)) {
            throw ValidationException::withMessages([
                'business_date' => __('treasury.day_closed', ['date' => $date]),
            ]);
        }
    }

    /**
     * Row lock on the clinic: closing takes it exclusive, money writes take it shared.
     * Only effective inside a transaction.
     *
     * Exclusive is FOR NO KEY UPDATE, not FOR UPDATE: it still waits for and blocks
     * FOR SHARE (money writes) and other closings, but not the FOR KEY SHARE that every
     * insert with a foreign key to tenants takes. FOR UPDATE stalled all of the clinic's
     * writes during a closing, and deadlocked a transaction that inserted a row (key share)
     * and then asked for FOR SHARE while a closing was queued between the two.
     */
    public const EXCLUSIVE_LOCK = 'for no key update';

    public function lockClinic(bool $exclusive): void
    {
        $query = Tenant::query()->whereKey($this->currentTenant->id());
        $exclusive ? $query->lock(self::EXCLUSIVE_LOCK) : $query->sharedLock();
        $query->first(['id']);
    }

    /**
     * Clinic hours of the weekday of $date.
     *
     * @return array{is_open: bool, open: string, close: string}
     */
    public function hoursFor(string $date): array
    {
        $tenant = Tenant::query()->findOrFail($this->currentTenant->id());
        $weekday = strtolower($this->localDay($date)->englishDayOfWeek);

        return $this->workingHours->resolveForTenant($tenant)[$weekday];
    }

    /**
     * Clinic closing time of $date (UTC). Null on a closed weekday.
     */
    public function closesAt(string $date): ?CarbonImmutable
    {
        $hours = $this->hoursFor($date);
        if (! $hours['is_open']) {
            return null;
        }

        [$hour, $minute] = array_map(intval(...), explode(':', $hours['close']));

        return $this->localDay($date)->setTime($hour, $minute)->utc();
    }

    /**
     * When $date closes by itself: closing time + grace. Null on a closed weekday.
     */
    public function autoCloseAt(string $date): ?CarbonImmutable
    {
        return $this->closesAt($date)?->addMinutes((int) config('clinic.treasury_auto_close_grace_minutes', 30));
    }

    /**
     * From when someone without treasury:history may close $date by hand: closing time − window.
     * Null on a closed weekday (no window).
     */
    public function receptionCloseFrom(string $date): ?CarbonImmutable
    {
        return $this->closesAt($date)?->subMinutes((int) config('clinic.treasury_reception_close_window_minutes', 30));
    }

    /**
     * The latest day whose hours are over at $now: today after its auto-close time, otherwise yesterday.
     * A closed weekday ends at midnight.
     */
    public function latestEndedDay(CarbonImmutable $now): string
    {
        $today = $now->setTimezone($this->timezone())->toDateString();
        $closesAt = $this->autoCloseAt($today);

        if ($closesAt !== null && $now->greaterThanOrEqualTo($closesAt)) {
            return $today;
        }

        return $this->localDay($today)->subDay()->toDateString();
    }

    public function nextDay(string $date): string
    {
        return $this->localDay($date)->addDay()->toDateString();
    }

    public function previousDay(string $date): string
    {
        return $this->localDay($date)->subDay()->toDateString();
    }

    private function localDay(string $date): CarbonImmutable
    {
        return CarbonImmutable::parse($date, $this->timezone())->startOfDay();
    }
}
