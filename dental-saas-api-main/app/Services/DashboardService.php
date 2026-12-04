<?php

namespace App\Services;

use App\Billing\Queries\InvoiceItemStateSql;
use App\Enums\AppointmentStatus;
use App\Enums\ExpenseCategory;
use App\Enums\InvoiceStatus;
use App\Enums\RefundReasonCode;
use App\Enums\UserRole;
use App\Http\Resources\V1\AppointmentResource;
use App\Http\Resources\V1\InventoryItemResource;
use App\Http\Resources\V1\InvoiceListResource;
use App\Models\Appointment;
use App\Models\InventoryItem;
use App\Models\Invoice;
use App\Models\Patient;
use App\Models\Refund;
use App\Models\User;
use App\Support\Roles\ClinicPermissionGate;
use App\Support\Tenancy\CurrentTenant;
use App\Treasury\BusinessDay;
use App\Treasury\DayTotals;
use App\Treasury\Money;
use App\Treasury\TreasuryLedger;
use Carbon\CarbonImmutable;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Gate;

class DashboardService
{
    public function __construct(
        private readonly TreasuryLedger $ledger,
        private readonly BusinessDay $businessDay,
    ) {}

    /**
     * Percent change versus the previous period.
     * A zero baseline with a positive current total is growth, not 0%.
     */
    private function percentChange(float $current, float $previous): float
    {
        if ($previous == 0.0) {
            return $current > 0 ? 100.0 : 0.0;
        }

        return round((($current - $previous) / $previous) * 100, 1);
    }

    /**
     * Clinic-local Y-m-d bounds: current from, current to, previous from, previous to.
     *
     * @return array{0: string, 1: string, 2: string, 3: string}
     */
    private function parseDateRange(?string $range): array
    {
        $now = $this->clinicNow();

        [$start, $end, $prevStart, $prevEnd] = match ($range) {
            'last_month' => [
                $now->startOfMonth()->subMonth(),
                $now->startOfMonth()->subMonth()->endOfMonth(),
                $now->startOfMonth()->subMonths(2),
                $now->startOfMonth()->subMonths(2)->endOfMonth(),
            ],
            'last_3_months' => $this->rollingMonths($now, 3),
            'last_6_months' => $this->rollingMonths($now, 6),
            'last_12_months' => $this->rollingMonths($now, 12),
            default => [
                $now->startOfMonth(),
                $now->endOfMonth(),
                $now->startOfMonth()->subMonth(),
                $now->startOfMonth()->subMonth()->endOfMonth(),
            ],
        };

        return [
            $start->toDateString(),
            $end->toDateString(),
            $prevStart->toDateString(),
            $prevEnd->toDateString(),
        ];
    }

    /**
     * From the start of the month N months ago through today, and the window of the same length before it.
     *
     * @return array{0: CarbonImmutable, 1: CarbonImmutable, 2: CarbonImmutable, 3: CarbonImmutable}
     */
    private function rollingMonths(CarbonImmutable $now, int $months): array
    {
        return [
            $now->startOfMonth()->subMonths($months),
            $now->startOfDay(),
            $now->startOfMonth()->subMonths($months * 2),
            $now->startOfMonth()->subMonths($months)->subDay(),
        ];
    }

    public function getFinancialAnalytics(): array
    {
        $now = $this->clinicNow();
        $startMtd = $now->startOfMonth()->toDateString();
        $endMtd = $now->endOfMonth()->toDateString();
        [$startMtdAt, $endMtdAt] = $this->clinicRangeUtc($startMtd, $endMtd);

        $chartFrom = $now->startOfMonth()->subMonths(5)->toDateString();
        $days = $this->ledger->forRange($chartFrom, $endMtd);
        $mtdTotals = $this->totalsBetween($startMtd, $endMtd, $days);
        $mtd = $this->moneyTotals($mtdTotals);

        $totalInvoicedMtd = (float) Invoice::whereBetween('created_at', [$startMtdAt, $endMtdAt])
            ->whereNotIn('status', [InvoiceStatus::REFUNDED->value, InvoiceStatus::CANCELLED->value])
            ->sum('total_amount');
        $totalCollectedMtd = $this->moneyNumber($mtd['payments']);
        $totalRefundedMtd = $this->moneyNumber($mtd['refunds']);
        $refundsCountMtd = $this->refundCount($startMtd, $endMtd);
        $netCollectedMtd = $this->moneyNumber($mtd['net']);
        $totalExpensesMtd = $this->moneyNumber($mtd['expenses']);
        $netProfitMtd = $this->moneyNumber($mtd['profit']);
        $collectionRateMtd = $totalInvoicedMtd > 0 ? round(($netCollectedMtd / $totalInvoicedMtd) * 100, 1) : 0.0;

        $outstandingPerformedAllTime = app(InvoiceItemStateSql::class)->sumOutstandingPerformedAllTime();

        $overdueAmount = $this->overdueAmountAllTime($now);

        $invoicesMtd = Invoice::whereBetween('created_at', [$startMtdAt, $endMtdAt])->get();
        $invoicesSummaryMtd = [
            'total_invoices' => $invoicesMtd->count(),
            'paid_invoices' => $invoicesMtd->filter(fn ($i) => $i->status->value === InvoiceStatus::PAID->value)->count(),
            'partially_paid_invoices' => $invoicesMtd->filter(fn ($i) => $i->status->value === InvoiceStatus::PARTIAL->value)->count(),
            'unpaid_invoices' => $invoicesMtd->filter(fn ($i) => $i->status->value === InvoiceStatus::UNPAID->value)->count(),
            'refunded_invoices' => $invoicesMtd->filter(fn ($i) => $i->status->value === InvoiceStatus::REFUNDED->value)->count(),
        ];

        $categories = [];
        $incomeData = [];
        $expenseData = [];

        for ($i = 5; $i >= 0; $i--) {
            $month = $now->startOfMonth()->subMonths($i);
            $monthMoney = $this->moneyTotals($this->totalsBetween(
                $month->toDateString(),
                $month->endOfMonth()->toDateString(),
                $days,
            ));

            $categories[] = $month->format('M');
            $incomeData[] = $this->moneyNumber($monthMoney['net']);
            $expenseData[] = $this->moneyNumber($monthMoney['expenses']);
        }

        return [
            'current_month' => $now->format('F Y'),
            'period' => [
                'from' => $startMtd,
                'to' => $endMtd,
            ],
            'kpis' => [
                'total_invoiced_mtd' => $totalInvoicedMtd,
                'total_collected_mtd' => $totalCollectedMtd,
                'total_refunded_mtd' => $totalRefundedMtd,
                'refunds_count_mtd' => $refundsCountMtd,
                'net_collected_mtd' => $netCollectedMtd,
                'total_expenses_mtd' => $totalExpensesMtd,
                'net_profit_mtd' => $netProfitMtd,
                'collection_rate_mtd' => $collectionRateMtd,
                'outstanding_performed_all_time' => $outstandingPerformedAllTime,
                'overdue_amount_all_time' => $overdueAmount,
            ],
            'refunds_by_reason_mtd' => array_map($this->moneyNumber(...), $this->refundsByReason($startMtd, $endMtd)),
            'invoices_summary_mtd' => $invoicesSummaryMtd,
            'expenses_breakdown_mtd' => $this->expenseCategories($mtdTotals),
            'charts' => [
                'categories' => $categories,
                'series' => [
                    ['name' => 'Income', 'data' => $incomeData],
                    ['name' => 'Expenses', 'data' => $expenseData],
                ],
            ],
        ];
    }

    public function getIncomeExpense(?string $range): array
    {
        [$start, $end, $prevStart, $prevEnd] = $this->parseDateRange($range);
        $days = $this->loadThroughMonthEnd($prevStart, $end);

        $current = $this->moneyTotals($this->totalsBetween($start, $end, $days));
        $previous = $this->moneyTotals($this->totalsBetween($prevStart, $prevEnd, $days));

        $totalIncome = $this->moneyNumber($current['net']);
        $totalExpenses = $this->moneyNumber($current['expenses']);

        $series = [];
        $curr = CarbonImmutable::parse($start)->startOfMonth();
        $endDate = CarbonImmutable::parse($end);
        while ($curr->lessThanOrEqualTo($endDate)) {
            $monthMoney = $this->moneyTotals($this->totalsBetween(
                $curr->toDateString(),
                $curr->endOfMonth()->toDateString(),
                $days,
            ));

            $series[] = [
                'period' => $curr->format('M Y'),
                'income' => $this->moneyNumber($monthMoney['net']),
                'expenses' => $this->moneyNumber($monthMoney['expenses']),
                'refunds' => $this->moneyNumber($monthMoney['refunds']),
            ];

            $curr = $curr->addMonth();
        }

        return [
            'total_income' => $totalIncome,
            'gross_income' => $this->moneyNumber($current['payments']),
            'total_refunded' => $this->moneyNumber($current['refunds']),
            'refunds_count' => $this->refundCount($start, $end),
            'income_change_pct' => $this->percentChange($totalIncome, $this->moneyNumber($previous['net'])),
            'total_expenses' => $totalExpenses,
            'expense_change_pct' => $this->percentChange($totalExpenses, $this->moneyNumber($previous['expenses'])),
            'series' => $series,
        ];
    }

    public function getPatients(?string $range): array
    {
        [$start, $end] = $this->parseDateRange($range);
        [$startAt, $endAt] = $this->clinicRangeUtc($start, $end);

        $appts = Appointment::whereBetween('scheduled_at', [$startAt, $endAt])->get();
        $getStatusCount = fn (AppointmentStatus $st) => $appts->filter(fn ($a) => $a->status === $st)->count();

        return [
            'scheduled' => $getStatusCount(AppointmentStatus::SCHEDULED),
            'checked_in' => $getStatusCount(AppointmentStatus::CHECKED_IN),
            'in_progress' => $getStatusCount(AppointmentStatus::IN_PROGRESS),
            'completed' => $getStatusCount(AppointmentStatus::COMPLETED),
            'no_show' => $getStatusCount(AppointmentStatus::NO_SHOW),
            'cancelled' => $getStatusCount(AppointmentStatus::CANCELLED),
        ];
    }

    public function getCashflow(?string $range): array
    {
        [$start, $end, $prevStart, $prevEnd] = $this->parseDateRange($range);
        $days = $this->loadThroughMonthEnd($prevStart, $end);

        $total = $this->moneyNumber($this->moneyTotals($this->totalsBetween($start, $end, $days))['net']);
        $prevTotal = $this->moneyNumber($this->moneyTotals($this->totalsBetween($prevStart, $prevEnd, $days))['net']);

        $points = [];
        $spanDays = CarbonImmutable::parse($start)->diffInDays(CarbonImmutable::parse($end));
        if ($spanDays <= 35) {
            $curr = CarbonImmutable::parse($start);
            $endDate = CarbonImmutable::parse($end);
            while ($curr->lessThanOrEqualTo($endDate)) {
                $date = $curr->toDateString();
                $points[] = [
                    'date' => $date,
                    'amount' => $this->moneyNumber($this->moneyTotals($this->totalsBetween($date, $date, $days))['net']),
                ];
                $curr = $curr->addDay();
            }
        } else {
            $curr = CarbonImmutable::parse($start)->startOfMonth();
            $endDate = CarbonImmutable::parse($end);
            while ($curr->lessThanOrEqualTo($endDate)) {
                $points[] = [
                    'date' => $curr->toDateString(),
                    'amount' => $this->moneyNumber($this->moneyTotals($this->totalsBetween(
                        $curr->toDateString(),
                        $curr->endOfMonth()->toDateString(),
                        $days,
                    ))['net']),
                ];
                $curr = $curr->addMonth();
            }
        }

        return [
            'total' => $total,
            'change_pct' => $this->percentChange($total, $prevTotal),
            'points' => $points,
        ];
    }

    public function getExpenseBreakdown(?string $range): array
    {
        [$start, $end] = $this->parseDateRange($range);
        $totals = $this->totalsBetween($start, $end);

        return [
            ...$this->expenseCategories($totals),
            'total' => $this->moneyNumber($totals->expensesTotal()),
        ];
    }

    public function getInvoiceStatus(?string $range): array
    {
        [$start, $end] = $this->parseDateRange($range);
        [$startAt, $endAt] = $this->clinicRangeUtc($start, $end);

        $byStatus = Invoice::query()
            ->whereBetween('created_at', [$startAt, $endAt])
            ->selectRaw('status, SUM(total_amount) AS total')
            ->groupBy('status')
            ->toBase()
            ->pluck('total', 'status');
        $amount = fn (InvoiceStatus $status): float => $this->moneyNumber(Money::of($byStatus[$status->value] ?? null));

        return [
            'paid' => $amount(InvoiceStatus::PAID),
            'partial' => $amount(InvoiceStatus::PARTIAL),
            'unpaid' => $amount(InvoiceStatus::UNPAID),
            'refunded' => $amount(InvoiceStatus::REFUNDED),
            'total' => $this->moneyNumber(Money::sum($byStatus)),
        ];
    }

    public function getRefundBreakdown(?string $range): array
    {
        [$start, $end] = $this->parseDateRange($range);

        $byReason = $this->refundsByReason($start, $end);

        return [
            'total_amount' => $this->moneyNumber(Money::sum($byReason)),
            'total_count' => $this->refundCount($start, $end),
            'by_reason' => array_map($this->moneyNumber(...), $byReason),
        ];
    }

    private function overdueAmountAllTime(CarbonImmutable $now): float
    {
        $tenantId = app(CurrentTenant::class)->id();

        $sql = 'SELECT COALESCE(SUM(GREATEST(0::numeric, '
            .'inv.total_amount - ('
            .'GREATEST(0::numeric, COALESCE(p.gross_paid, 0::numeric) - COALESCE(r.refunded, 0::numeric))'
            .' + COALESCE(p.deducted, 0::numeric)'
            .'))), 0::numeric) AS overdue '
            .'FROM invoices inv '
            .'LEFT JOIN ('
            .'SELECT invoice_id, SUM(amount) AS gross_paid, SUM(deduct_amount) AS deducted '
            .'FROM payments WHERE tenant_id = ? AND deleted_at IS NULL GROUP BY invoice_id'
            .') p ON p.invoice_id = inv.id '
            .'LEFT JOIN ('
            .'SELECT invoice_id, SUM(amount) AS refunded '
            .'FROM refunds WHERE tenant_id = ? GROUP BY invoice_id'
            .') r ON r.invoice_id = inv.id '
            .'WHERE inv.tenant_id = ? AND inv.deleted_at IS NULL '
            .'AND inv.status IN (?, ?) AND inv.created_at < ?';

        $record = DB::selectOne($sql, [
            $tenantId,
            $tenantId,
            $tenantId,
            InvoiceStatus::UNPAID->value,
            InvoiceStatus::PARTIAL->value,
            $now->startOfDay()->utc(),
        ]);

        return round((float) ($record->overdue ?? 0), 2);
    }

    /**
     * Sum of one forRange result over an inclusive clinic-local range.
     * $days is that result when several totals share one query.
     *
     * @param  array<string, DayTotals>|null  $days
     */
    private function totalsBetween(string $from, string $to, ?array $days = null): DayTotals
    {
        $days ??= $this->ledger->forRange($from, $to);
        $sum = DayTotals::empty();

        foreach ($days as $date => $day) {
            if ($date >= $from && $date <= $to) {
                $sum = $sum->plus($day);
            }
        }

        return $sum;
    }

    /**
     * One ledger read from $from through the end of the month that contains $to.
     * Month buckets include the rest of that month; header totals stay clipped to $to.
     *
     * @return array<string, DayTotals>
     */
    private function loadThroughMonthEnd(string $from, string $to): array
    {
        $through = CarbonImmutable::parse($to)->endOfMonth()->toDateString();

        return $this->ledger->forRange($from, $through);
    }

    /**
     * Payments, refunds and expenses for a set of days.
     *
     * @return array{payments: string, refunds: string, expenses: string, net: string, profit: string}
     */
    private function moneyTotals(DayTotals $totals): array
    {
        // Cash movements move the drawer, the owner and the bank; they are not revenue or expenses.
        $payments = $totals->paymentsTotal();
        $refunds = $totals->refundsTotal();
        $expenses = $totals->expensesTotal();
        $net = bcsub($payments, $refunds, 2);

        return [
            'payments' => $payments,
            'refunds' => $refunds,
            'expenses' => $expenses,
            'net' => $net,
            'profit' => bcsub($net, $expenses, 2),
        ];
    }

    /**
     * @return array<string, float>
     */
    private function expenseCategories(DayTotals $totals): array
    {
        $categories = [];

        foreach (ExpenseCategory::cases() as $category) {
            $categories[$category->value] = $this->moneyNumber($totals->expensesByCategory[$category->value] ?? Money::ZERO);
        }

        return $categories;
    }

    /**
     * Two-decimal strings, so the total is summed exactly.
     *
     * @return array<string, string>
     */
    private function refundsByReason(string $from, string $to): array
    {
        $rows = Refund::query()
            ->whereBetween('business_date', [$from, $to])
            ->selectRaw('reason_code, SUM(amount) AS total')
            ->groupBy('reason_code')
            ->toBase()
            ->get();

        $sums = [];
        foreach ($rows as $row) {
            $sums[(string) $row->reason_code] = $row->total;
        }

        $breakdown = [];
        foreach (RefundReasonCode::ordered() as $reason) {
            $breakdown[$reason->value] = Money::of($sums[$reason->value] ?? null);
        }

        return $breakdown;
    }

    private function refundCount(string $from, string $to): int
    {
        return Refund::query()->whereBetween('business_date', [$from, $to])->count();
    }

    private function moneyNumber(string $amount): float
    {
        return round((float) $amount, 2);
    }

    /**
     * @return array{0: CarbonImmutable, 1: CarbonImmutable}
     */
    private function clinicRangeUtc(string $from, string $to): array
    {
        $timezone = $this->businessDay->timezone();

        return [
            CarbonImmutable::parse($from, $timezone)->startOfDay()->utc(),
            CarbonImmutable::parse($to, $timezone)->endOfDay()->utc(),
        ];
    }

    private function clinicNow(): CarbonImmutable
    {
        return CarbonImmutable::now($this->businessDay->timezone());
    }

    /**
     * One round-trip payload for the clinic dashboard overview.
     * Permission checks stay the same as the individual endpoints; denied
     * sections are empty rather than 403 so one request can serve every role.
     *
     * @return array<string, mixed>
     */
    public function getClinicOverview(User $user, ?string $dateFrom, ?string $dateTo): array
    {
        $user->loadMissing('clinicMembers.roles');
        $gate = app(ClinicPermissionGate::class);

        $appointmentsQuery = Appointment::query()->with([
            'patient',
            'doctor',
            'service:id,name_ar,name_en,category',
            'treatmentSessions.treatment.template',
        ]);

        $today = $this->businessDay->today();
        [$todayStart, $todayEnd] = $this->clinicRangeUtc($today, $today);

        if (is_string($dateFrom) && $dateFrom !== '') {
            $appointmentsQuery->where('scheduled_at', '>=', $dateFrom);
        } else {
            $appointmentsQuery->where('scheduled_at', '>=', $todayStart);
        }

        if (is_string($dateTo) && $dateTo !== '') {
            $appointmentsQuery->where('scheduled_at', '<=', $dateTo);
        } else {
            $appointmentsQuery->where('scheduled_at', '<=', $todayEnd);
        }

        if ($user->hasClinicRole(UserRole::DOCTOR) && ! $user->isOwner()) {
            $appointmentsQuery->where('doctor_id', $user->id);
        }

        $todayAppointments = $appointmentsQuery
            ->latest('scheduled_at')
            ->limit(100)
            ->get();

        $canFinancials = $user->clinicCan(
            'dashboard:financials',
            $gate->baselineAllows($user, 'dashboard:financials')
        ) && $user->clinicCan(
            'invoice:view',
            $gate->baselineAllows($user, 'invoice:view')
        );

        $invoices = [];
        $totalInvoicedAllTime = null;
        $outstandingBalanceAllTime = null;

        if ($canFinancials) {
            $invoiceRows = Invoice::query()
                ->with(['patient', 'creator'])
                ->withBalanceSums()
                ->newestFirst()
                ->limit(50)
                ->get();
            $invoices = InvoiceListResource::collection($invoiceRows)->resolve();
            $itemStateSql = app(InvoiceItemStateSql::class);
            $totalInvoicedAllTime = $itemStateSql->sumTotalInvoicedAllTime();
            $outstandingBalanceAllTime = $itemStateSql->sumOutstandingInvoiceBalanceAllTime();
        }

        $canInventoryAlerts = Gate::allows('viewAny', InventoryItem::class)
            && $user->clinicCan(
                'inventory:alerts',
                $gate->baselineAllows($user, 'inventory:alerts')
            );

        $lowStockItems = [];
        $expiryAlertItems = [];

        if ($canInventoryAlerts) {
            $lowStockItems = InventoryItemResource::collection(
                InventoryItem::query()->where('is_active', true)->lowStock()->latest()->orderByDesc('id')->limit(50)->get()
            )->resolve();
            $expiryAlertItems = InventoryItemResource::collection(
                InventoryItem::query()
                    ->where('is_active', true)
                    ->where('current_quantity', '>', 0)
                    ->expiryAlert()
                    ->orderBy('expiry_date')
                    ->orderBy('id')
                    ->limit(50)
                    ->get()
            )->resolve();
        }

        return [
            'today_appointments' => AppointmentResource::collection($todayAppointments)->resolve(),
            'total_patients' => Patient::query()->count(),
            'invoices' => $invoices,
            'total_invoiced_all_time' => $totalInvoicedAllTime,
            'outstanding_balance_all_time' => $outstandingBalanceAllTime,
            'low_stock_items' => $lowStockItems,
            'expiry_alert_items' => $expiryAlertItems,
        ];
    }
}
