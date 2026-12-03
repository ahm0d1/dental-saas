<?php

namespace App\Treasury;

use App\Models\CashClosing;
use App\Models\CashHandover;
use App\Models\User;
use Illuminate\Database\Eloquent\Builder;
use Illuminate\Support\Carbon;
use Illuminate\Support\Facades\DB;
use Illuminate\Validation\ValidationException;

/**
 * Owner review of cash differences: a day count that differs from expected, and a hand-over where
 * either side counted a difference. A review is a mark (who, when, optional note); it moves no money.
 */
final class DifferenceReviews
{
    public function __construct(
        private readonly BusinessDay $businessDay,
    ) {}

    public function reviewDay(string $date, User $actor, ?string $note): CashClosing
    {
        return DB::transaction(function () use ($date, $actor, $note): CashClosing {
            // Same lock as reopen, so a review never lands on a closing that is being reopened.
            $this->businessDay->lockClinic(exclusive: true);

            $closing = CashClosing::query()->active()->where('business_date', $date)->first();

            if ($closing instanceof CashClosing && $closing->reviewed_at !== null) {
                $this->fail('treasury.already_reviewed');
            }

            if (! $closing instanceof CashClosing || ! $closing->hasCountDifference()) {
                $this->fail('treasury.nothing_to_review');
            }

            $closing->update($this->mark($actor, $note));

            return $closing;
        });
    }

    public function reviewHandover(CashHandover $handover, User $actor, ?string $note): CashHandover
    {
        return DB::transaction(function () use ($handover, $actor, $note): CashHandover {
            $this->businessDay->lockClinic(exclusive: true);

            /** @var CashHandover $handover */
            $handover = CashHandover::query()->lockForUpdate()->findOrFail($handover->id);

            if ($handover->reviewed_at !== null) {
                $this->fail('treasury.already_reviewed');
            }

            if (! $handover->hasDifference()) {
                $this->fail('treasury.nothing_to_review');
            }

            if (! $this->isFinal($handover, $this->businessDay->lastClosedDate())) {
                $this->fail('treasury.handover_not_final');
            }

            $handover->update($this->mark($actor, $note));

            return $handover;
        });
    }

    public function closingNeedsReview(CashClosing $closing): bool
    {
        return $closing->reviewed_at === null && $closing->reopened_at === null && $closing->hasCountDifference();
    }

    public function handoverNeedsReview(CashHandover $handover, ?string $lastClosed): bool
    {
        return $handover->reviewed_at === null && $handover->hasDifference() && $this->isFinal($handover, $lastClosed);
    }

    /**
     * Days with a count or hand-over difference still waiting for review (oldest first).
     *
     * @return list<string>
     */
    public function unreviewedDates(): array
    {
        $dates = CashClosing::query()
            ->active()
            ->whereNull('reviewed_at')
            ->whereNotNull('counted_cash')
            ->whereRaw('counted_cash <> COALESCE(count_expected_cash, expected_cash)')
            ->get(['business_date'])
            ->map(fn (CashClosing $closing): string => $closing->business_date->format('Y-m-d'))
            ->all();

        $lastClosed = $this->businessDay->lastClosedDate();

        $handovers = CashHandover::query()
            ->whereNull('reviewed_at')
            ->where(function (Builder $query): void {
                $query->whereColumn('handed_cash', '<>', 'expected_cash')
                    ->orWhere(fn (Builder $received): Builder => $received->whereNotNull('received_at')->whereColumn('received_cash', '<>', 'received_expected'));
            })
            ->get(['business_date', 'received_at'])
            ->filter(fn (CashHandover $handover): bool => $this->isFinal($handover, $lastClosed))
            ->map(fn (CashHandover $handover): string => $handover->business_date->format('Y-m-d'))
            ->all();

        $all = array_values(array_unique([...$dates, ...$handovers]));
        sort($all);

        return $all;
    }

    /**
     * A hand-over is final once received, or once its day is closed (nobody can receive it any more).
     */
    private function isFinal(CashHandover $handover, ?string $lastClosed): bool
    {
        return $handover->received_at !== null
            || ($lastClosed !== null && $handover->business_date->format('Y-m-d') <= $lastClosed);
    }

    /**
     * @return array{reviewed_by: string, reviewed_at: Carbon, review_note: string|null}
     */
    private function mark(User $actor, ?string $note): array
    {
        return [
            'reviewed_by' => $actor->id,
            'reviewed_at' => now(),
            'review_note' => $note !== null && trim($note) !== '' ? trim($note) : null,
        ];
    }

    private function fail(string $key): never
    {
        throw ValidationException::withMessages(['review' => __($key)]);
    }
}
