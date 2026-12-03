<?php

namespace App\Treasury;

use App\Enums\CashMovementType;
use App\Enums\PaymentMethod;
use App\Models\CashMovement;
use App\Models\Expense;
use App\Models\Payment;
use App\Models\Refund;
use Carbon\CarbonInterface;
use Illuminate\Database\Eloquent\Builder;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Support\Collection;

/**
 * SQL sums of money rows by treasury day. Tenant and soft-delete scopes apply.
 */
final class TreasuryLedger
{
    public function forDay(string $date): DayTotals
    {
        return $this->forRange($date, $date)[$date] ?? DayTotals::empty();
    }

    /**
     * Only days that have rows are returned, keyed by Y-m-d.
     *
     * @return array<string, DayTotals>
     */
    public function forRange(string $from, string $to): array
    {
        /** @var array<string, array{payments: array<string, string>, refunds: array<string, string>, expenses: array<string, string>, categories: array<string, string>, movements: array<string, string>, deductions: string}> $days */
        $days = [];
        $touch = function (string $date) use (&$days): void {
            $days[$date] ??= ['payments' => [], 'refunds' => [], 'expenses' => [], 'categories' => [], 'movements' => [], 'deductions' => Money::ZERO];
        };

        $payments = Payment::query()
            ->whereBetween('business_date', [$from, $to])
            ->selectRaw('business_date, method, SUM(amount) AS total, SUM(deduct_amount) AS deducted')
            ->groupBy('business_date', 'method')
            ->toBase()
            ->get();

        foreach ($payments as $row) {
            $date = $this->date($row->business_date);
            $touch($date);
            $days[$date]['payments'][$row->method] = Money::of($row->total);
            $days[$date]['deductions'] = bcadd($days[$date]['deductions'], Money::of($row->deducted), 2);
        }

        foreach ($this->grouped(Refund::query(), 'business_date', 'method', $from, $to) as $row) {
            $date = $this->date($row->day);
            $touch($date);
            $days[$date]['refunds'][$row->bucket] = Money::of($row->total);
        }

        foreach ($this->grouped(Expense::query(), 'expense_date', 'method', $from, $to) as $row) {
            $date = $this->date($row->day);
            $touch($date);
            $days[$date]['expenses'][$row->bucket] = Money::of($row->total);
        }

        foreach ($this->grouped(Expense::query(), 'expense_date', 'category', $from, $to) as $row) {
            $date = $this->date($row->day);
            $touch($date);
            $days[$date]['categories'][$row->bucket] = Money::of($row->total);
        }

        foreach ($this->grouped(CashMovement::query(), 'business_date', 'type', $from, $to) as $row) {
            $date = $this->date($row->day);
            $touch($date);
            $days[$date]['movements'][$row->bucket] = Money::of($row->total);
        }

        $empty = DayTotals::empty();
        $totals = [];

        foreach ($days as $date => $day) {
            $totals[$date] = new DayTotals(
                array_merge($empty->payments, $day['payments']),
                array_merge($empty->refunds, $day['refunds']),
                array_merge($empty->expenses, $day['expenses']),
                array_merge($empty->expensesByCategory, $day['categories']),
                array_merge($empty->movementsByType, $day['movements']),
                $day['deductions'],
            );
        }

        ksort($totals);

        return $totals;
    }

    /**
     * Net cash of the days strictly after $after (or since the beginning) and strictly before $before.
     */
    public function cashNetBetween(?string $after, string $before): string
    {
        $cash = PaymentMethod::CASH->value;

        $in = Money::sum([
            $this->sumBetween(Payment::query()->where('method', $cash), 'business_date', $after, $before),
            $this->sumBetween(CashMovement::query()->where('type', CashMovementType::CASH_IN->value), 'business_date', $after, $before),
        ]);

        $out = Money::sum([
            $this->sumBetween(Refund::query()->where('method', $cash), 'business_date', $after, $before),
            $this->sumBetween(Expense::query()->where('method', $cash), 'expense_date', $after, $before),
            $this->sumBetween(CashMovement::query()->where('type', '!=', CashMovementType::CASH_IN->value), 'business_date', $after, $before),
        ]);

        return bcsub($in, $out, 2);
    }

    /**
     * Net cash of $date's rows created after $after (or from the start) up to and including $upTo.
     * Hand-overs use it: their counts split the day by time.
     */
    public function cashNetCreated(string $date, ?CarbonInterface $after, CarbonInterface $upTo): string
    {
        $cash = PaymentMethod::CASH->value;

        $in = Money::sum([
            $this->sumCreated(Payment::query()->where('method', $cash), 'business_date', $date, $after, $upTo),
            $this->sumCreated(CashMovement::query()->where('type', CashMovementType::CASH_IN->value), 'business_date', $date, $after, $upTo),
        ]);

        $out = Money::sum([
            $this->sumCreated(Refund::query()->where('method', $cash), 'business_date', $date, $after, $upTo),
            $this->sumCreated(Expense::query()->where('method', $cash), 'expense_date', $date, $after, $upTo),
            $this->sumCreated(CashMovement::query()->where('type', '!=', CashMovementType::CASH_IN->value), 'business_date', $date, $after, $upTo),
        ]);

        return bcsub($in, $out, 2);
    }

    /**
     * @template TModel of Model
     *
     * @param  Builder<TModel>  $query
     */
    private function sumCreated(Builder $query, string $dateColumn, string $date, ?CarbonInterface $after, CarbonInterface $upTo): string
    {
        $query->where($dateColumn, $date)->where('created_at', '<=', $upTo);

        if ($after !== null) {
            $query->where('created_at', '>', $after);
        }

        return Money::of($query->sum('amount'));
    }

    /**
     * @template TModel of Model
     *
     * @param  Builder<TModel>  $query
     * @return Collection<int, \stdClass> rows with day, bucket, total
     */
    private function grouped(Builder $query, string $dateColumn, string $bucketColumn, string $from, string $to): Collection
    {
        return $query
            ->whereBetween($dateColumn, [$from, $to])
            ->selectRaw("{$dateColumn} AS day, {$bucketColumn} AS bucket, SUM(amount) AS total")
            ->groupBy($dateColumn, $bucketColumn)
            ->toBase()
            ->get();
    }

    /**
     * @template TModel of Model
     *
     * @param  Builder<TModel>  $query
     */
    private function sumBetween(Builder $query, string $dateColumn, ?string $after, string $before): string
    {
        if ($after !== null) {
            $query->where($dateColumn, '>', $after);
        }

        return Money::of($query->where($dateColumn, '<', $before)->sum('amount'));
    }

    private function date(mixed $value): string
    {
        return substr((string) $value, 0, 10);
    }
}
