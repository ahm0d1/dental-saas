<?php

namespace App\Treasury;

use App\Enums\CashMovementType;
use App\Enums\PaymentMethod;
use App\Models\CashClosing;
use App\Models\CashHandover;
use App\Models\CashMovement;
use App\Models\Expense;
use App\Models\Payment;
use App\Models\Refund;
use App\Models\User;
use Carbon\CarbonInterface;

/**
 * Who did what on a treasury day: money each person recorded, and the drawer split into
 * periods by hand-overs, each with the person who held it and their difference.
 */
final class DayBreakdown
{
    public function __construct(private readonly TreasuryLedger $ledger) {}

    /**
     * @return list<array<string, mixed>>
     */
    public function byUser(string $date): array
    {
        $people = [];
        $row = function (?string $userId) use (&$people): string {
            $key = $userId ?? '';
            $zeros = array_fill_keys(array_map(fn (PaymentMethod $method): string => $method->value, PaymentMethod::cases()), Money::ZERO);
            $people[$key] ??= [
                'payments' => $zeros,
                'deductions' => Money::ZERO,
                'refunds' => $zeros,
                'expenses' => $zeros,
                'movements_in' => Money::ZERO,
                'movements_out' => Money::ZERO,
            ];

            return $key;
        };

        $payments = Payment::query()->where('business_date', $date)
            ->selectRaw('received_by AS user_id, method, SUM(amount) AS total, SUM(deduct_amount) AS deducted')
            ->groupBy('received_by', 'method')->toBase()->get();
        foreach ($payments as $line) {
            $key = $row($line->user_id);
            $people[$key]['payments'][$line->method] = Money::of($line->total);
            $people[$key]['deductions'] = bcadd($people[$key]['deductions'], Money::of($line->deducted), 2);
        }

        $refunds = Refund::query()->where('business_date', $date)
            ->selectRaw('refunded_by AS user_id, method, SUM(amount) AS total')
            ->groupBy('refunded_by', 'method')->toBase()->get();
        foreach ($refunds as $line) {
            $people[$row($line->user_id)]['refunds'][$line->method] = Money::of($line->total);
        }

        $expenses = Expense::query()->where('expense_date', $date)
            ->selectRaw('created_by AS user_id, method, SUM(amount) AS total')
            ->groupBy('created_by', 'method')->toBase()->get();
        foreach ($expenses as $line) {
            $people[$row($line->user_id)]['expenses'][$line->method] = Money::of($line->total);
        }

        $movements = CashMovement::query()->where('business_date', $date)
            ->selectRaw('created_by AS user_id, type, SUM(amount) AS total')
            ->groupBy('created_by', 'type')->toBase()->get();
        foreach ($movements as $line) {
            $key = $row($line->user_id);
            $side = CashMovementType::from($line->type)->isInflow() ? 'movements_in' : 'movements_out';
            $people[$key][$side] = bcadd($people[$key][$side], Money::of($line->total), 2);
        }

        $names = User::query()->whereIn('id', array_filter(array_keys($people)))->pluck('name', 'id');
        $cash = PaymentMethod::CASH->value;
        $result = [];

        foreach ($people as $userId => $money) {
            $in = bcadd($money['payments'][$cash], $money['movements_in'], 2);
            $out = Money::sum([$money['refunds'][$cash], $money['expenses'][$cash], $money['movements_out']]);

            $result[] = [
                'user' => $userId === '' ? null : ['id' => (string) $userId, 'name' => (string) ($names[$userId] ?? '')],
                ...$money,
                'cash_net' => bcsub($in, $out, 2),
            ];
        }

        return $result;
    }

    /**
     * The drawer by hand-over periods. The last period ends with the day's count.
     *
     * @return list<array<string, mixed>>
     */
    public function periods(string $date, string $opening, ?CashClosing $closing): array
    {
        $handovers = CashHandover::query()
            ->with(['handedBy', 'receivedBy'])
            ->where('business_date', $date)
            ->orderBy('handed_at')
            ->get();

        $holder = $handovers->first()?->handedBy;
        $base = $opening;
        $since = null;
        $periods = [];

        foreach ($handovers as $handover) {
            $periods[] = $this->period($holder, $since, $handover->handed_at, $base, Money::of($handover->expected_cash), Money::of($handover->handed_cash), 'handover');

            $received = $handover->received_at !== null;
            $holder = $received ? $handover->receivedBy : null;
            $base = Money::of($received ? $handover->received_cash : $handover->handed_cash);
            $since = $received ? $handover->received_at : $handover->handed_at;
        }

        if ($handovers->isEmpty()) {
            $holder = $closing?->countedBy;
        }

        $counted = $closing?->counted_cash;
        $periods[] = $this->period(
            $holder,
            $since,
            $closing?->closed_at,
            $base,
            bcadd($base, $this->ledger->cashNetCreated($date, $since, now()), 2),
            $counted !== null ? Money::of($counted) : null,
            $closing !== null ? 'day_close' : 'open',
        );

        return $periods;
    }

    /**
     * @return array<string, mixed>
     */
    private function period(?User $holder, ?CarbonInterface $from, ?CarbonInterface $to, string $opening, string $expected, ?string $counted, string $endsWith): array
    {
        return [
            'holder' => $holder ? ['id' => $holder->id, 'name' => $holder->name] : null,
            'from' => $from?->toISOString(),
            'to' => $to?->toISOString(),
            'ends_with' => $endsWith,
            'opening' => $opening,
            'expected' => $expected,
            'counted' => $counted,
            'difference' => $counted !== null ? bcsub($counted, $expected, 2) : null,
        ];
    }
}
