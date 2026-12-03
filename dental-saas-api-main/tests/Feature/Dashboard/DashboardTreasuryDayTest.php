<?php

namespace Tests\Feature\Dashboard;

use App\Enums\InvoiceStatus;
use App\Enums\RefundReasonCode;
use App\Enums\UserRole;
use App\Models\Expense;
use App\Models\Invoice;
use App\Models\Payment;
use Illuminate\Support\Carbon;
use Tests\TestCase;

class DashboardTreasuryDayTest extends TestCase
{
    private const DAY = '2026-11-07';

    protected function setUp(): void
    {
        parent::setUp();

        $this->actingAsTenantUser(role: UserRole::OWNER);

        // 22:30 UTC on Nov 6 is 00:30 on Nov 7 in Cairo.
        $this->travelTo(Carbon::parse('2026-11-06 22:30:00', 'UTC'));
    }

    public function test_dashboard_money_uses_the_clinic_day_and_all_payment_methods(): void
    {
        $invoice = Invoice::factory()->create(['total_amount' => 200, 'status' => InvoiceStatus::UNPAID]);

        $this->postJson("/api/v1/invoices/{$invoice->id}/payments", [
            'amount' => 50,
            'method' => 'cash',
        ])->assertCreated();
        $this->postJson("/api/v1/invoices/{$invoice->id}/payments", [
            'amount' => 80,
            'method' => 'card',
        ])->assertCreated();
        $this->postJson("/api/v1/invoices/{$invoice->id}/refunds", [
            'amount' => 10,
            'reason_code' => RefundReasonCode::DUPLICATE_PAYMENT->value,
        ])->assertCreated();
        $this->postJson('/api/v1/expenses', [
            'category' => 'rent',
            'amount' => 25,
        ])->assertCreated();

        $day = $this->getJson('/api/v1/treasury/days/'.self::DAY)->assertOk();
        $paymentsByMethod = $day->json('data.by_method.payments');
        $this->assertIsArray($paymentsByMethod);

        $this->assertSame('50.00', $day->json('data.cash.payments'));
        $this->assertSame('80.00', $paymentsByMethod['card']);
        $allPayments = $this->sumMoney($paymentsByMethod);
        $this->assertEquals(130.0, $allPayments);

        $income = $this->getJson('/api/v1/dashboard/income-expense?range=this_month')->assertOk();
        $this->assertEquals($allPayments, $income->json('data.gross_income'));
        $this->assertEquals($this->sumMoney($day->json('data.by_method.refunds')), $income->json('data.total_refunded'));
        $this->assertEquals($this->sumMoney($day->json('data.by_method.expenses')), $income->json('data.total_expenses'));
        $this->assertEquals(120.0, $income->json('data.total_income'));
        $this->assertSame('Nov 2026', $income->json('data.series.0.period'));
        $this->assertEquals(120.0, $income->json('data.series.0.income'));
        $this->assertEquals(25.0, $income->json('data.series.0.expenses'));
        $this->assertEquals(10.0, $income->json('data.series.0.refunds'));

        $points = collect($this->getJson('/api/v1/dashboard/cashflow?range=this_month')->assertOk()->json('data.points'));
        $this->assertEquals(0.0, $points->firstWhere('date', '2026-11-06')['amount']);
        $this->assertEquals(120.0, $points->firstWhere('date', self::DAY)['amount']);

        $analytics = $this->getJson('/api/v1/dashboard/financial-analytics')->assertOk();
        $this->assertSame('November 2026', $analytics->json('data.current_month'));
        $this->assertSame('2026-11-01', $analytics->json('data.period.from'));
        $this->assertSame('2026-11-30', $analytics->json('data.period.to'));
        $this->assertEquals($allPayments, $analytics->json('data.kpis.total_collected_mtd'));
        $this->assertEquals(10.0, $analytics->json('data.kpis.total_refunded_mtd'));
        $this->assertEquals(25.0, $analytics->json('data.kpis.total_expenses_mtd'));
    }

    public function test_month_ranges_do_not_overflow_on_the_31st(): void
    {
        $this->travelTo(Carbon::parse('2026-03-31 10:00:00', 'Africa/Cairo'));

        $points = $this->getJson('/api/v1/dashboard/cashflow?range=last_month')
            ->assertOk()
            ->json('data.points');

        $this->assertIsArray($points);
        $this->assertSame('2026-02-01', $points[0]['date']);
        $this->assertSame('2026-02-28', $points[array_key_last($points)]['date']);

        $this->getJson('/api/v1/dashboard/financial-analytics')
            ->assertOk()
            ->assertJsonPath('data.charts.categories', ['Oct', 'Nov', 'Dec', 'Jan', 'Feb', 'Mar']);
    }

    public function test_soft_deleted_payment_and_expense_are_not_counted(): void
    {
        $invoice = Invoice::factory()->create(['total_amount' => 200, 'status' => InvoiceStatus::UNPAID]);

        $this->postJson("/api/v1/invoices/{$invoice->id}/payments", [
            'amount' => 40,
            'method' => 'cash',
        ])->assertCreated();

        $deletedPaymentId = $this->postJson("/api/v1/invoices/{$invoice->id}/payments", [
            'amount' => 75,
            'method' => 'card',
        ])->assertCreated()->json('data.id');
        Payment::query()->findOrFail($deletedPaymentId)->delete();

        $deletedExpenseId = $this->postJson('/api/v1/expenses', [
            'category' => 'rent',
            'amount' => 30,
        ])->assertCreated()->json('data.id');
        Expense::query()->findOrFail($deletedExpenseId)->delete();

        $day = $this->getJson('/api/v1/treasury/days/'.self::DAY)->assertOk();
        $this->assertSame('40.00', $day->json('data.by_method.payments.cash'));
        $this->assertSame('0.00', $day->json('data.by_method.payments.card'));
        $this->assertSame('40.00', $day->json('data.cash.payments'));
        $this->assertSame('0.00', $day->json('data.expenses_by_category.rent'));

        $income = $this->getJson('/api/v1/dashboard/income-expense?range=this_month')->assertOk();
        $this->assertEquals(40.0, $income->json('data.gross_income'));
        $this->assertEquals(0.0, $income->json('data.total_expenses'));

        $points = collect($this->getJson('/api/v1/dashboard/cashflow?range=this_month')->assertOk()->json('data.points'));
        $this->assertEquals(40.0, $points->firstWhere('date', self::DAY)['amount']);
    }

    /**
     * @param  array<string, mixed>  $amounts
     */
    private function sumMoney(array $amounts): float
    {
        $total = 0.0;

        foreach ($amounts as $amount) {
            $total = round($total + (float) $amount, 2);
        }

        return $total;
    }
}
