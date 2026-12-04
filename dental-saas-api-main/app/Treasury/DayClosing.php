<?php

namespace App\Treasury;

use App\Models\CashClosing;
use App\Models\CashClosingRevision;
use App\Models\CashHandover;
use App\Models\User;
use Carbon\CarbonImmutable;
use Illuminate\Support\Facades\DB;
use Illuminate\Validation\ValidationException;

/**
 * Write side of the treasury: close a day (by hand or automatically), record its cash count, reopen it.
 * Every write holds the clinic row FOR UPDATE, so money rows cannot slip into a day while it closes.
 */
final class DayClosing
{
    private const EARLIEST_DATE = '2000-01-01';

    private const NO_REVIEW = ['reviewed_by' => null, 'reviewed_at' => null, 'review_note' => null];

    public function __construct(
        private readonly BusinessDay $businessDay,
        private readonly DailyTreasuryReport $report,
        private readonly TreasuryLedger $ledger,
        private readonly TreasuryAccess $access,
    ) {}

    /**
     * Closes $date by hand ($actor) or automatically ($actor null). Earlier open days with money rows
     * close first, each with its own snapshot, so no day is frozen without a closing.
     * Someone without treasury:history closes only near the end of the day and with the count.
     */
    public function close(string $date, ?User $actor, ?string $countedCash = null, ?string $notes = null): CashClosing
    {
        return DB::transaction(function () use ($date, $actor, $countedCash, $notes): CashClosing {
            $this->businessDay->lockClinic(exclusive: true);

            if ($date > $this->businessDay->today()) {
                $this->fail('business_date', 'treasury.future_date');
            }

            if ($this->businessDay->isClosed($date)) {
                $this->fail('business_date', 'treasury.already_closed');
            }

            $reopened = $this->firstReopenedDay();
            if ($reopened !== null && $reopened < $date) {
                // Closing a later day would close the reopened one as an automatic closing
                // and drop its count: whoever reopened it closes it again by hand first.
                throw ValidationException::withMessages([
                    'business_date' => __('treasury.reopened_day_open', ['date' => $reopened]),
                ]);
            }

            if ($actor !== null && ! $this->access->can($actor, 'treasury:history')) {
                $this->assertMayCloseWithoutHistory($date, $countedCash);
            }

            $before = $this->businessDay->previousDay($date);
            foreach ($this->openDaysWithRows($before) as $earlier) {
                $this->closeDay($earlier, null);
            }

            return $this->closeDay($date, $actor, $countedCash, $notes);
        });
    }

    public function recordCount(string $date, User $actor, string $countedCash, ?string $notes): CashClosing
    {
        return DB::transaction(function () use ($date, $actor, $countedCash, $notes): CashClosing {
            $this->businessDay->lockClinic(exclusive: true);

            $closing = CashClosing::query()->active()->where('business_date', $date)->first();

            if (! $closing instanceof CashClosing) {
                $this->fail('business_date', 'treasury.day_not_closed');
            }

            if ($closing->counted_cash !== null) {
                $this->fail('business_date', 'treasury.already_counted');
            }

            $this->applyCount($closing, $actor, $countedCash, $notes);
            $closing->save();
            $this->carryForward($date, $this->countedOverExpected($closing));

            return $closing;
        });
    }

    /**
     * Only the last closed day. Its count and review are cleared because its rows may change again;
     * the closing as it stood is kept as a revision, with who reopened it.
     */
    public function reopen(string $date, ?User $actor = null): CashClosing
    {
        return DB::transaction(function () use ($date, $actor): CashClosing {
            $this->businessDay->lockClinic(exclusive: true);

            if ($this->businessDay->lastClosedDate() !== $date) {
                $this->fail('business_date', 'treasury.not_last_closed');
            }

            /** @var CashClosing $closing */
            $closing = CashClosing::query()->active()->where('business_date', $date)->firstOrFail();
            CashClosingRevision::snapshot($closing, $actor);
            // The day carries its expected cash again instead of its count.
            $this->carryForward($date, bcsub('0', $this->countedOverExpected($closing), 2));
            $closing->update([
                'reopened_at' => now(),
                'counted_cash' => null,
                'count_expected_cash' => null,
                'notes' => null,
                'counted_by' => null,
                'counted_at' => null,
                'reviewed_by' => null,
                'reviewed_at' => null,
                'review_note' => null,
            ]);

            return $closing;
        });
    }

    /**
     * Closes, oldest first, every ended day with money rows that has no closing, each with its own
     * snapshot. It stops before a reopened day, which waits to be closed by hand.
     *
     * @return list<CashClosing>
     */
    public function autoClose(CarbonImmutable $now): array
    {
        $ended = $this->businessDay->latestEndedDay($now);
        $lastClosed = $this->businessDay->lastClosedDate();

        // Nothing ended since the last closing: skip the clinic lock on most runs.
        if ($lastClosed !== null && $ended <= $lastClosed) {
            return [];
        }

        return DB::transaction(function () use ($ended): array {
            $this->businessDay->lockClinic(exclusive: true);

            // A reopened day waits for a closing by hand, and so does every day after it:
            // days close in order, and closing a later one would close it too.
            $reopened = $this->firstReopenedDay();
            $due = array_values(array_filter(
                $this->openDaysWithRows($ended),
                fn (string $day): bool => $reopened === null || $day < $reopened,
            ));

            return array_map(fn (string $day): CashClosing => $this->closeDay($day, null), $due);
        });
    }

    /**
     * Snapshots opening and expected cash. Caller holds the clinic lock and has checked the day is open.
     */
    private function closeDay(string $date, ?User $actor, ?string $countedCash = null, ?string $notes = null): CashClosing
    {
        $opening = $this->report->openingCash($date);

        /** @var CashClosing $closing */
        $closing = CashClosing::query()->firstOrNew(['business_date' => $date]);
        $closing->fill([
            'opening_cash' => $opening,
            'expected_cash' => bcadd($opening, $this->ledger->forDay($date)->cashNet(), 2),
            'auto_closed' => $actor === null,
            'closed_by' => $actor?->id,
            'closed_at' => now(),
            'counted_cash' => null,
            'count_expected_cash' => null,
            'notes' => null,
            'counted_by' => null,
            'counted_at' => null,
            'reopened_at' => null,
            'reviewed_by' => null,
            'reviewed_at' => null,
            'review_note' => null,
        ]);

        if ($actor !== null && $countedCash !== null) {
            $this->applyCount($closing, $actor, $countedCash, $notes);
        }

        $closing->save();
        $this->carryForward($date, $this->countedOverExpected($closing));

        return $closing;
    }

    /**
     * Days after the last closing, up to $until, that have money rows (oldest first).
     *
     * @return list<string>
     */
    private function openDaysWithRows(string $until): array
    {
        $lastClosed = $this->businessDay->lastClosedDate();
        $from = $lastClosed !== null ? $this->businessDay->nextDay($lastClosed) : self::EARLIEST_DATE;

        if ($until < $from) {
            return [];
        }

        return array_keys($this->ledger->forRange($from, $until));
    }

    /**
     * Reception closes only from the window before closing time (any time for an earlier day),
     * and with the blind count, so the count matches the drawer at close.
     */
    /**
     * Earliest day that was reopened and not closed again (reopen() keeps its closing row).
     */
    private function firstReopenedDay(): ?string
    {
        $closing = CashClosing::query()
            ->whereNotNull('reopened_at')
            ->orderBy('business_date')
            ->first(['business_date']);

        return $closing?->business_date->format('Y-m-d');
    }

    private function assertMayCloseWithoutHistory(string $date, ?string $countedCash): void
    {
        if ($countedCash === null) {
            $this->fail('counted_cash', 'treasury.count_required_to_close');
        }

        if ($date < $this->businessDay->today()) {
            return;
        }

        $from = $this->businessDay->receptionCloseFrom($date);

        if ($from !== null && now()->lessThan($from)) {
            throw ValidationException::withMessages([
                'business_date' => __('treasury.close_too_early', [
                    'time' => $from->setTimezone($this->businessDay->timezone())->format('H:i'),
                ]),
            ]);
        }
    }

    private function applyCount(CashClosing $closing, User $actor, string $countedCash, ?string $notes): void
    {
        $counted = Money::of($countedCash);
        $notes = $notes !== null && trim($notes) !== '' ? trim($notes) : null;

        // A blind counter does not know the difference, so only someone who sees it must explain it.
        $seesDifference = $this->access->can($actor, 'treasury:history');

        if ($seesDifference && $notes === null && bccomp($counted, Money::of($closing->expected_cash), 2) !== 0) {
            $this->fail('notes', 'treasury.notes_required_for_difference');
        }

        $closing->fill([
            'counted_cash' => $counted,
            'count_expected_cash' => $this->countExpected($closing),
            'notes' => $notes,
            'counted_by' => $actor->id,
            'counted_at' => now(),
        ]);
    }

    /**
     * Cash the person counting answers for: what they took over at the day's last hand-over (the
     * received count, or the handed count when nobody received it) plus cash moved since.
     * Without hand-overs, the day's expected cash.
     */
    private function countExpected(CashClosing $closing): string
    {
        $date = $closing->business_date->format('Y-m-d');
        $last = CashHandover::query()->where('business_date', $date)->orderByDesc('handed_at')->first();

        if (! $last instanceof CashHandover) {
            return Money::of($closing->expected_cash);
        }

        $received = $last->received_at !== null;
        $base = Money::of($received ? $last->received_cash : $last->handed_cash);

        return bcadd($base, $this->ledger->cashNetCreated($date, $received ? $last->received_at : $last->handed_at, now()), 2);
    }

    /**
     * How much more (or less) the day carries to the next one than its expected cash.
     */
    private function countedOverExpected(CashClosing $closing): string
    {
        return bcsub(Money::of($closing->carriedCash()), Money::of($closing->expected_cash), 2);
    }

    /**
     * The cash $date carries to the next day changed by $delta. Snapshots taken from the old value
     * move with it: each later closing's opening and expected, and the first hand-over of each later
     * day, up to the first counted closing (its count is what it carries). A difference that moves
     * loses its review, so the owner sees it again.
     */
    private function carryForward(string $date, string $delta): void
    {
        if (bccomp($delta, '0', 2) === 0) {
            return;
        }

        $closings = CashClosing::query()->active()->where('business_date', '>', $date)->get()
            ->keyBy(fn (CashClosing $closing): string => $closing->business_date->format('Y-m-d'));
        $firstHandovers = CashHandover::query()->where('business_date', '>', $date)->orderBy('handed_at')->get()
            ->unique(fn (CashHandover $handover): string => $handover->business_date->format('Y-m-d'))
            ->keyBy(fn (CashHandover $handover): string => $handover->business_date->format('Y-m-d'));

        $days = array_unique([...$closings->keys()->all(), ...$firstHandovers->keys()->all()]);
        sort($days);

        foreach ($days as $day) {
            $handover = $firstHandovers->get($day);
            if ($handover instanceof CashHandover) {
                $handover->update(['expected_cash' => bcadd(Money::of($handover->expected_cash), $delta, 2), ...self::NO_REVIEW]);
            }

            $closing = $closings->get($day);
            if (! $closing instanceof CashClosing) {
                continue;
            }

            $changes = [
                'opening_cash' => bcadd(Money::of($closing->opening_cash), $delta, 2),
                'expected_cash' => bcadd(Money::of($closing->expected_cash), $delta, 2),
            ];

            // Without hand-overs the counter answered for the whole day, so their difference moves too.
            if ($closing->counted_cash !== null && ! $handover instanceof CashHandover) {
                $changes['count_expected_cash'] = bcadd(Money::of($closing->countExpectedCash()), $delta, 2);
                $changes += self::NO_REVIEW;
            }

            $closing->update($changes);

            if ($closing->counted_cash !== null) {
                return;
            }
        }
    }

    private function fail(string $field, string $key): never
    {
        throw ValidationException::withMessages([$field => __($key)]);
    }
}
