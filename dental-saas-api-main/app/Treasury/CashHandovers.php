<?php

namespace App\Treasury;

use App\Models\CashHandover;
use App\Models\User;
use Carbon\CarbonInterface;
use Illuminate\Support\Facades\DB;
use Illuminate\Validation\ValidationException;

/**
 * Handing the drawer over during the day. Each write holds the clinic row FOR UPDATE, so money
 * rows committed before it are inside its count and rows after it are outside.
 */
final class CashHandovers
{
    public function __construct(
        private readonly BusinessDay $businessDay,
        private readonly DailyTreasuryReport $report,
        private readonly TreasuryLedger $ledger,
    ) {}

    /**
     * The person leaving counts the drawer. Expected = what they took over + cash moved since.
     */
    public function handOver(User $actor, string $countedCash, ?string $notes): CashHandover
    {
        return DB::transaction(function () use ($actor, $countedCash, $notes): CashHandover {
            $this->businessDay->lockClinic(exclusive: true);
            $date = $this->businessDay->forNewEntry();

            if (CashHandover::query()->pendingOn($date)->exists()) {
                $this->fail('treasury.handover_pending');
            }

            // After a received hand-over only the receiver holds the drawer; before it, anyone may start.
            $holder = CashHandover::query()->with('receivedBy')->lastReceivedOn($date)->first()?->receivedBy;
            if ($holder instanceof User && $holder->id !== $actor->id) {
                $this->fail('treasury.handover_not_holder', ['name' => $holder->name]);
            }

            $now = now();
            [$base, $since] = $this->responsibility($date);

            /** @var CashHandover $handover */
            $handover = CashHandover::query()->create([
                'business_date' => $date,
                'handed_by' => $actor->id,
                'handed_at' => $now,
                'expected_cash' => bcadd($base, $this->ledger->cashNetCreated($date, $since, $now), 2),
                'handed_cash' => Money::of($countedCash),
                'notes' => $this->clean($notes),
            ]);

            return $handover;
        });
    }

    /**
     * The person arriving counts again. Expected = what was handed + cash moved since the hand-over.
     */
    public function receive(CashHandover $handover, User $actor, string $countedCash, ?string $notes): CashHandover
    {
        return DB::transaction(function () use ($handover, $actor, $countedCash, $notes): CashHandover {
            $this->businessDay->lockClinic(exclusive: true);

            /** @var CashHandover $handover */
            $handover = CashHandover::query()->lockForUpdate()->findOrFail($handover->id);
            $date = $handover->business_date->format('Y-m-d');

            if ($handover->received_at !== null) {
                $this->fail('treasury.handover_received');
            }

            if ($date !== $this->businessDay->forNewEntry()) {
                $this->fail('treasury.handover_day_changed');
            }

            if ($handover->handed_by === $actor->id) {
                $this->fail('treasury.handover_same_user');
            }

            $now = now();
            $handover->update([
                'received_by' => $actor->id,
                'received_at' => $now,
                'received_expected' => bcadd(
                    Money::of($handover->handed_cash),
                    $this->ledger->cashNetCreated($date, $handover->handed_at, $now),
                    2,
                ),
                'received_cash' => Money::of($countedCash),
                'received_notes' => $this->clean($notes),
            ]);

            return $handover;
        });
    }

    /**
     * An owner edited or deleted a money row of $date (an open day). The expected cash of that
     * day's hand-overs, and of later open days (their opening moved), is computed again from the
     * rows as they are now. A difference that moves loses its review.
     */
    public function refreshExpected(string $date): void
    {
        $days = CashHandover::query()
            ->where('business_date', '>=', $date)
            ->orderBy('business_date')
            ->distinct()
            ->pluck('business_date')
            ->map(fn (mixed $day): string => substr((string) $day, 0, 10));

        foreach ($days as $day) {
            $this->refreshDay($day);
        }
    }

    private function refreshDay(string $date): void
    {
        $base = $this->report->openingCash($date);
        $since = null;

        foreach (CashHandover::query()->where('business_date', $date)->orderBy('handed_at')->get() as $handover) {
            $expected = bcadd($base, $this->ledger->cashNetCreated($date, $since, $handover->handed_at), 2);
            $changed = bccomp($expected, Money::of($handover->expected_cash), 2) !== 0;
            $handover->expected_cash = $expected;

            if ($handover->received_at !== null) {
                $receivedExpected = bcadd(
                    Money::of($handover->handed_cash),
                    $this->ledger->cashNetCreated($date, $handover->handed_at, $handover->received_at),
                    2,
                );
                $changed = $changed || bccomp($receivedExpected, Money::of($handover->received_expected), 2) !== 0;
                $handover->received_expected = $receivedExpected;
            }

            if ($changed) {
                $handover->fill(['reviewed_by' => null, 'reviewed_at' => null, 'review_note' => null])->save();
            }

            // Same chain as handOver(): the next count starts from what was received.
            if ($handover->received_at === null) {
                return;
            }
            $base = Money::of($handover->received_cash);
            $since = $handover->received_at;
        }
    }

    /**
     * Cash the person now holding the drawer took over, and since when:
     * the last received hand-over of the day, otherwise the day's opening cash.
     *
     * @return array{0: string, 1: CarbonInterface|null}
     */
    private function responsibility(string $date): array
    {
        $last = CashHandover::query()->lastReceivedOn($date)->first();

        if ($last instanceof CashHandover && $last->received_at !== null) {
            return [Money::of($last->received_cash), $last->received_at];
        }

        return [$this->report->openingCash($date), null];
    }

    private function clean(?string $notes): ?string
    {
        return $notes !== null && trim($notes) !== '' ? trim($notes) : null;
    }

    /**
     * @param  array<string, string>  $replace
     */
    private function fail(string $key, array $replace = []): never
    {
        throw ValidationException::withMessages(['handover' => __($key, $replace)]);
    }
}
