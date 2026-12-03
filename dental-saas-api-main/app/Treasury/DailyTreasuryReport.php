<?php

namespace App\Treasury;

use App\Enums\AuditAction;
use App\Models\AuditLog;
use App\Models\CashClosing;
use App\Models\CashClosingRevision;
use App\Models\CashHandover;
use App\Models\CashMovement;
use App\Models\Expense;
use App\Models\Payment;
use App\Models\Refund;
use App\Models\User;
use Illuminate\Support\Collection;

/**
 * Read side of the treasury: status, one day, and a range of days.
 * Closed days use the opening/expected snapshots stored at close.
 */
final class DailyTreasuryReport
{
    public function __construct(
        private readonly TreasuryLedger $ledger,
        private readonly BusinessDay $businessDay,
        private readonly DayBreakdown $breakdown,
        private readonly DifferenceReviews $reviews,
    ) {}

    /**
     * @return array<string, mixed>
     */
    public function status(): array
    {
        $today = $this->businessDay->today();
        $current = $this->businessDay->forNewEntry();

        return [
            'today' => $today,
            'current_business_date' => $current,
            'last_closed_date' => $this->businessDay->lastClosedDate(),
            'timezone' => $this->businessDay->timezone(),
            'working_hours_today' => $this->businessDay->hoursFor($today),
            'auto_close_at' => $this->businessDay->autoCloseAt($current)?->toISOString(),
            'reception_close_from' => $this->businessDay->receptionCloseFrom($current)?->toISOString(),
            'pending_handover' => $this->pendingHandover($current),
            'drawer_holder' => $this->user(CashHandover::query()->with('receivedBy')->lastReceivedOn($current)->first()?->receivedBy),
            'pending_count_dates' => CashClosing::query()
                ->pendingCount()
                ->orderBy('business_date')
                ->get(['business_date'])
                ->map(fn (CashClosing $closing): string => $closing->business_date->format('Y-m-d'))
                ->all(),
            'unreviewed_dates' => $this->reviews->unreviewedDates(),
        ];
    }

    /**
     * Cash the drawer should hold right now: the current business day's opening plus its cash so far.
     * Only for treasury:history (it would end a blind count).
     */
    public function cashOnHand(): string
    {
        $date = $this->businessDay->forNewEntry();

        return bcadd($this->openingCash($date), $this->ledger->forDay($date)->cashNet(), 2);
    }

    /**
     * Status for someone who cannot review differences: whether a difference exists is not theirs to see.
     *
     * @param  array<string, mixed>  $status
     * @return array<string, mixed>
     */
    public static function statusWithoutReviews(array $status): array
    {
        unset($status['unreviewed_dates']);

        return $status;
    }

    /**
     * @return array<string, mixed>
     */
    public function day(string $date): array
    {
        $closing = CashClosing::query()->active()->with(['closedBy', 'countedBy', 'reviewedBy'])->where('business_date', $date)->first();
        $totals = $this->ledger->forDay($date);
        $opening = $closing ? Money::of($closing->opening_cash) : $this->openingCash($date);
        $expected = $closing ? Money::of($closing->expected_cash) : bcadd($opening, $totals->cashNet(), 2);

        return [
            'business_date' => $date,
            'blind' => false,
            'status' => $this->businessDay->isClosed($date) ? 'closed' : 'open',
            'opening_cash' => $opening,
            'cash' => [
                'payments' => $totals->payments['cash'],
                'refunds' => $totals->refunds['cash'],
                'expenses' => $totals->expenses['cash'],
                'movements_in' => $totals->movementsIn(),
                'movements_out' => $totals->movementsOut(),
                'expected' => $expected,
            ],
            'by_method' => [
                'payments' => $totals->payments,
                'refunds' => $totals->refunds,
                'expenses' => $totals->expenses,
            ],
            'expenses_by_category' => $totals->expensesByCategory,
            'movements_by_type' => $totals->movementsByType,
            'deductions' => $totals->deductions,
            'closing' => $closing ? $this->closingPayload($closing) : null,
            'handovers' => CashHandover::query()
                ->with(['handedBy', 'receivedBy', 'reviewedBy'])
                ->where('business_date', $date)
                ->orderBy('handed_at')
                ->get()
                ->map(fn (CashHandover $handover): array => $this->handoverPayload($handover))
                ->all(),
            'by_user' => $this->breakdown->byUser($date),
            'periods' => $this->breakdown->periods($date, $opening, $closing),
            'transactions' => $this->transactions($date),
            'deleted_transactions' => $this->transactions($date, deleted: true),
            'earlier_closings' => $this->earlierClosings($date),
        ];
    }

    /**
     * The day for someone who counts the drawer blind: no opening, expected, totals or difference.
     * Each transaction row stays, so the day's work can still be checked line by line.
     *
     * @param  array<string, mixed>  $day
     * @return array<string, mixed>
     */
    public static function withoutTotals(array $day): array
    {
        unset(
            $day['opening_cash'], $day['cash'], $day['by_method'], $day['expenses_by_category'],
            $day['movements_by_type'], $day['deductions'], $day['by_user'], $day['periods'],
            $day['deleted_transactions'], $day['earlier_closings'],
        );

        if (is_array($day['closing'] ?? null)) {
            unset(
                $day['closing']['expected_cash'], $day['closing']['difference'], $day['closing']['needs_review'],
                $day['closing']['count_expected_cash'], $day['closing']['count_difference'],
                $day['closing']['reviewed_by'], $day['closing']['reviewed_at'], $day['closing']['review_note'],
            );
        }

        if (is_array($day['handovers'] ?? null)) {
            $day['handovers'] = array_map(self::handoverWithoutAmounts(...), $day['handovers']);
        }

        $day['blind'] = true;

        return $day;
    }

    /**
     * A hand-over for a blind counter: who and when only. Notes can carry amounts, so they go too.
     *
     * @param  array<string, mixed>  $handover
     * @return array<string, mixed>
     */
    public static function handoverWithoutAmounts(array $handover): array
    {
        return array_diff_key($handover, array_flip([
            'expected_cash', 'handed_cash', 'handover_difference', 'notes',
            'received_expected', 'received_cash', 'receive_difference', 'received_notes',
            'needs_review', 'reviewed_by', 'reviewed_at', 'review_note',
        ]));
    }

    /**
     * @return array<string, mixed>
     */
    public function handoverPayload(CashHandover $handover): array
    {
        $received = $handover->received_at !== null;

        return [
            'id' => $handover->id,
            'business_date' => $handover->business_date->format('Y-m-d'),
            'status' => $received ? 'received' : 'pending',
            'handed_by' => $this->user($handover->handedBy),
            'handed_at' => $handover->handed_at->toISOString(),
            'expected_cash' => Money::of($handover->expected_cash),
            'handed_cash' => Money::of($handover->handed_cash),
            'handover_difference' => bcsub(Money::of($handover->handed_cash), Money::of($handover->expected_cash), 2),
            'notes' => $handover->notes,
            'received_by' => $this->user($handover->receivedBy),
            'received_at' => $handover->received_at?->toISOString(),
            'received_expected' => $received ? Money::of($handover->received_expected) : null,
            'received_cash' => $received ? Money::of($handover->received_cash) : null,
            'receive_difference' => $received
                ? bcsub(Money::of($handover->received_cash), Money::of($handover->received_expected), 2)
                : null,
            'received_notes' => $handover->received_notes,
            'needs_review' => $this->reviews->handoverNeedsReview($handover, $this->businessDay->lastClosedDate()),
            'reviewed_by' => $this->user($handover->reviewedBy),
            'reviewed_at' => $handover->reviewed_at?->toISOString(),
            'review_note' => $handover->review_note,
        ];
    }

    /**
     * @return array{id: string, handed_by: array{id: string, name: string}|null, handed_at: string}|null
     */
    private function pendingHandover(string $date): ?array
    {
        $handover = CashHandover::query()->with('handedBy')->pendingOn($date)->first();

        return $handover instanceof CashHandover ? [
            'id' => $handover->id,
            'handed_by' => $this->user($handover->handedBy),
            'handed_at' => $handover->handed_at->toISOString(),
        ] : null;
    }

    /**
     * Days with activity or a closing between $from and $to, plus totals for the range.
     *
     * @return array{days: list<array<string, mixed>>, totals: array<string, mixed>}
     */
    public function history(string $from, string $to): array
    {
        $byDate = $this->ledger->forRange($from, $to);
        $closings = CashClosing::query()
            ->active()
            ->with('countedBy')
            ->whereBetween('business_date', [$from, $to])
            ->get()
            ->keyBy(fn (CashClosing $closing): string => $closing->business_date->format('Y-m-d'));

        $dates = array_unique([...array_keys($byDate), ...$closings->keys()->all()]);
        sort($dates);

        $running = $this->openingCash($from);
        $lastClosed = $this->businessDay->lastClosedDate();
        $range = DayTotals::empty();
        $differenceTotal = Money::ZERO;
        $days = [];

        foreach ($dates as $date) {
            $totals = $byDate[$date] ?? DayTotals::empty();
            /** @var CashClosing|null $closing */
            $closing = $closings->get($date);

            $opening = $closing ? Money::of($closing->opening_cash) : $running;
            $expected = $closing ? Money::of($closing->expected_cash) : bcadd($opening, $totals->cashNet(), 2);
            $difference = $closing?->difference();
            $counted = $closing?->counted_cash;

            $days[] = [
                'business_date' => $date,
                'status' => $lastClosed !== null && $date <= $lastClosed ? 'closed' : 'open',
                'auto_closed' => (bool) $closing?->auto_closed,
                'opening_cash' => $opening,
                'cash_in' => $totals->cashIn(),
                'cash_out' => $totals->cashOut(),
                'expected_cash' => $expected,
                'counted_cash' => $counted !== null ? Money::of($counted) : null,
                'difference' => $difference,
                'count_expected_cash' => $closing !== null && $counted !== null ? Money::of($closing->countExpectedCash()) : null,
                'count_difference' => $closing?->countDifference(),
                'counted_by' => $this->user($closing?->countedBy),
            ];

            $running = $closing ? Money::of($closing->carriedCash()) : $expected;
            $range = $range->plus($totals);
            if ($difference !== null) {
                $differenceTotal = bcadd($differenceTotal, $difference, 2);
            }
        }

        return [
            'days' => $days,
            'totals' => [
                'payments' => $range->payments,
                'refunds' => $range->refunds,
                'expenses' => $range->expenses,
                'movements_in' => $range->movementsIn(),
                'movements_out' => $range->movementsOut(),
                'deductions' => $range->deductions,
                'difference' => $differenceTotal,
            ],
        ];
    }

    /**
     * Cash in the drawer when $date starts: what the last closing before it carried,
     * plus the net cash of any open days in between.
     */
    public function openingCash(string $date): string
    {
        $previous = CashClosing::query()
            ->active()
            ->where('business_date', '<', $date)
            ->orderByDesc('business_date')
            ->first();

        $base = $previous ? Money::of($previous->carriedCash()) : Money::ZERO;
        $after = $previous?->business_date->format('Y-m-d');

        return bcadd($base, $this->ledger->cashNetBetween($after, $date), 2);
    }

    /**
     * @return array<string, mixed>
     */
    private function closingPayload(CashClosing $closing): array
    {
        return [
            'expected_cash' => Money::of($closing->expected_cash),
            'auto_closed' => $closing->auto_closed,
            'closed_by' => $this->user($closing->closedBy),
            'closed_at' => $closing->closed_at->toISOString(),
            'counted_cash' => $closing->counted_cash !== null ? Money::of($closing->counted_cash) : null,
            'difference' => $closing->difference(),
            'count_expected_cash' => $closing->counted_cash !== null ? Money::of($closing->countExpectedCash()) : null,
            'count_difference' => $closing->countDifference(),
            'notes' => $closing->notes,
            'counted_by' => $this->user($closing->countedBy),
            'counted_at' => $closing->counted_at?->toISOString(),
            'needs_review' => $this->reviews->closingNeedsReview($closing),
            'reviewed_by' => $this->user($closing->reviewedBy),
            'reviewed_at' => $closing->reviewed_at?->toISOString(),
            'review_note' => $closing->review_note,
        ];
    }

    /**
     * Every money row of the day, oldest first. With $deleted, only the soft-deleted payments,
     * expenses and cash movements (refunds are never deleted), each with who deleted it and when.
     *
     * @return list<array<string, mixed>>
     */
    private function transactions(string $date, bool $deleted = false): array
    {
        $payments = ($deleted ? Payment::onlyTrashed() : Payment::query())->with(['invoice.patient', 'receiver'])->where('business_date', $date)->get()
            ->map(fn (Payment $payment): array => [
                'kind' => 'payment',
                'id' => $payment->id,
                'direction' => 'in',
                'amount' => Money::of($payment->amount),
                'method' => $payment->method,
                'subtype' => null,
                'occurred_at' => $payment->created_at?->toISOString(),
                'description' => $payment->notes,
                'deduct_amount' => Money::of($payment->deduct_amount),
                'deduct_reason' => $payment->deduct_reason,
                'user' => $this->user($payment->receiver),
                'invoice_id' => $payment->invoice_id,
                'patient_name' => data_get($payment, 'invoice.patient.full_name'),
                'deleted_at' => $payment->deleted_at?->toISOString(),
            ]);

        $refunds = $deleted ? collect() : Refund::query()->with(['invoice.patient', 'refundedBy'])->where('business_date', $date)->get()
            ->map(fn (Refund $refund): array => [
                'kind' => 'refund',
                'id' => $refund->id,
                'direction' => 'out',
                'amount' => Money::of($refund->amount),
                'method' => $refund->method,
                'subtype' => $refund->reason_code->value,
                'occurred_at' => $refund->created_at?->toISOString(),
                'description' => $refund->reason_note,
                'user' => $this->user($refund->refundedBy),
                'invoice_id' => $refund->invoice_id,
                'patient_name' => data_get($refund, 'invoice.patient.full_name'),
            ]);

        $expenses = ($deleted ? Expense::onlyTrashed() : Expense::query())->with('creator')->where('expense_date', $date)->get()
            ->map(fn (Expense $expense): array => [
                'kind' => 'expense',
                'id' => $expense->id,
                'direction' => 'out',
                'amount' => Money::of($expense->amount),
                'method' => $expense->method->value,
                'subtype' => $expense->category instanceof \BackedEnum ? $expense->category->value : (string) $expense->category,
                'occurred_at' => $expense->created_at?->toISOString(),
                'description' => $expense->title,
                'user' => $this->user($expense->creator),
                'deleted_at' => $expense->deleted_at?->toISOString(),
            ]);

        $movements = ($deleted ? CashMovement::onlyTrashed() : CashMovement::query())->with('creator')->where('business_date', $date)->get()
            ->map(fn (CashMovement $movement): array => [
                'kind' => 'movement',
                'id' => $movement->id,
                'direction' => $movement->type->direction(),
                'amount' => Money::of($movement->amount),
                'method' => 'cash',
                'subtype' => $movement->type->value,
                'occurred_at' => $movement->created_at?->toISOString(),
                'description' => $movement->notes,
                'user' => $this->user($movement->creator),
                'deleted_at' => $movement->deleted_at?->toISOString(),
            ]);

        /** @var Collection<int, array<string, mixed>> $all */
        $all = collect([...$payments, ...$refunds, ...$expenses, ...$movements]);

        if (! $deleted) {
            return $all
                ->map(fn (array $row): array => array_diff_key($row, ['deleted_at' => true]))
                ->sortBy(fn (array $row): string => (string) $row['occurred_at'])
                ->values()
                ->all();
        }

        $deletedBy = $this->deletedBy($all->pluck('id')->all());

        return $all
            ->map(fn (array $row): array => [...$row, 'deleted_by' => $deletedBy[$row['id']] ?? null])
            ->sortBy(fn (array $row): string => (string) $row['deleted_at'])
            ->values()
            ->all();
    }

    /**
     * Who deleted each row, from the audit log (the latest "deleted" entry per row).
     *
     * @param  list<string>  $ids
     * @return array<string, array{id: string, name: string}|null>
     */
    private function deletedBy(array $ids): array
    {
        if ($ids === []) {
            return [];
        }

        return AuditLog::query()
            ->with('user')
            ->where('action', AuditAction::DELETED)
            ->whereIn('auditable_type', [
                (new Payment)->getMorphClass(),
                (new Expense)->getMorphClass(),
                (new CashMovement)->getMorphClass(),
            ])
            ->whereIn('auditable_id', $ids)
            ->orderBy('created_at')
            ->get()
            ->mapWithKeys(fn (AuditLog $log): array => [
                (string) $log->auditable_id => $this->user($log->user instanceof User ? $log->user : null),
            ])
            ->all();
    }

    /**
     * Closings of this day before it was reopened, newest first.
     *
     * @return list<array<string, mixed>>
     */
    private function earlierClosings(string $date): array
    {
        return CashClosingRevision::query()
            ->with(['closedBy', 'countedBy', 'reviewedBy', 'reopenedBy'])
            ->where('business_date', $date)
            ->orderByDesc('reopened_at')
            ->get()
            ->map(fn (CashClosingRevision $revision): array => [
                'opening_cash' => Money::of($revision->opening_cash),
                'expected_cash' => Money::of($revision->expected_cash),
                'auto_closed' => $revision->auto_closed,
                'closed_by' => $this->user($revision->closedBy),
                'closed_at' => $revision->closed_at->toISOString(),
                'counted_cash' => $revision->counted_cash !== null ? Money::of($revision->counted_cash) : null,
                'difference' => $revision->difference(),
                'notes' => $revision->notes,
                'counted_by' => $this->user($revision->countedBy),
                'counted_at' => $revision->counted_at?->toISOString(),
                'reviewed_by' => $this->user($revision->reviewedBy),
                'reviewed_at' => $revision->reviewed_at?->toISOString(),
                'review_note' => $revision->review_note,
                'reopened_by' => $this->user($revision->reopenedBy),
                'reopened_at' => $revision->reopened_at->toISOString(),
            ])
            ->values()
            ->all();
    }

    /**
     * @return array{id: string, name: string}|null
     */
    private function user(?User $user): ?array
    {
        return $user ? ['id' => $user->id, 'name' => $user->name] : null;
    }
}
