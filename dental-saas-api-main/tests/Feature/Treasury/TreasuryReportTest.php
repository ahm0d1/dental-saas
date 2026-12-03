<?php

namespace Tests\Feature\Treasury;

use App\Enums\CashMovementType;
use App\Enums\ExpenseCategory;
use App\Enums\PaymentMethod;
use App\Enums\UserRole;
use App\Models\CashClosing;
use App\Models\CashMovement;
use App\Models\Expense;
use App\Models\Payment;
use App\Models\Refund;
use App\Models\User;
use Illuminate\Support\Carbon;
use Laravel\Sanctum\Sanctum;
use Tests\TestCase;

class TreasuryReportTest extends TestCase
{
    private User $owner;

    protected function setUp(): void
    {
        parent::setUp();

        $this->owner = $this->actingAsTenantUser(role: UserRole::OWNER);

        // 10:00 in Cairo on Friday Nov 6; default hours are 09:00-21:00 every day.
        $this->travelTo(Carbon::parse('2026-11-06 08:00:00', 'UTC'));
    }

    public function test_day_report_adds_up_cash_and_lists_every_row(): void
    {
        CashClosing::factory()->create([
            'business_date' => '2026-11-04',
            'opening_cash' => 0,
            'expected_cash' => 1100,
            'counted_cash' => 1000,
        ]);
        Payment::factory()->create(['business_date' => '2026-11-05', 'amount' => 150, 'method' => 'cash']);

        Payment::factory()->create(['amount' => 500, 'method' => 'cash', 'deduct_amount' => 20, 'deduct_reason' => 'Discount']);
        Payment::factory()->create(['amount' => 300, 'method' => 'card']);
        Refund::factory()->create(['amount' => 100, 'method' => 'cash']);
        $this->expense(ExpenseCategory::LAB, 50, PaymentMethod::CASH);
        $this->expense(ExpenseCategory::RENT, 2000, PaymentMethod::TRANSFER);
        CashMovement::factory()->create(['type' => CashMovementType::OWNER_WITHDRAWAL, 'amount' => 200, 'created_by' => $this->owner->id]);
        CashMovement::factory()->create(['type' => CashMovementType::CASH_IN, 'amount' => 30, 'notes' => 'Change', 'created_by' => $this->owner->id]);

        $this->getJson('/api/v1/treasury/days/2026-11-06')
            ->assertOk()
            ->assertJsonPath('data.status', 'open')
            ->assertJsonPath('data.opening_cash', '1150.00')
            ->assertJsonPath('data.cash.payments', '500.00')
            ->assertJsonPath('data.cash.refunds', '100.00')
            ->assertJsonPath('data.cash.expenses', '50.00')
            ->assertJsonPath('data.cash.movements_in', '30.00')
            ->assertJsonPath('data.cash.movements_out', '200.00')
            ->assertJsonPath('data.cash.expected', '1330.00')
            ->assertJsonPath('data.by_method.payments.card', '300.00')
            ->assertJsonPath('data.by_method.expenses.transfer', '2000.00')
            ->assertJsonPath('data.expenses_by_category.lab', '50.00')
            ->assertJsonPath('data.expenses_by_category.rent', '2000.00')
            ->assertJsonPath('data.movements_by_type.owner_withdrawal', '200.00')
            ->assertJsonPath('data.deductions', '20.00')
            ->assertJsonPath('data.closing', null)
            ->assertJsonCount(7, 'data.transactions');
    }

    public function test_closed_day_uses_the_snapshot_taken_at_close(): void
    {
        CashClosing::factory()->create([
            'business_date' => '2026-11-06',
            'opening_cash' => 999,
            'expected_cash' => 1234,
            'counted_cash' => 1200,
            'notes' => 'Short 34',
            'counted_by' => $this->owner->id,
            'counted_at' => now(),
        ]);

        $this->getJson('/api/v1/treasury/days/2026-11-06')
            ->assertOk()
            ->assertJsonPath('data.status', 'closed')
            ->assertJsonPath('data.opening_cash', '999.00')
            ->assertJsonPath('data.cash.expected', '1234.00')
            ->assertJsonPath('data.closing.auto_closed', true)
            ->assertJsonPath('data.closing.closed_by', null)
            ->assertJsonPath('data.closing.counted_cash', '1200.00')
            ->assertJsonPath('data.closing.difference', '-34.00')
            ->assertJsonPath('data.closing.counted_by.id', $this->owner->id);
    }

    public function test_status_reports_the_current_day_and_pending_counts(): void
    {
        CashClosing::factory()->create(['business_date' => '2026-11-04', 'expected_cash' => 10]);
        CashClosing::factory()->create(['business_date' => '2026-11-05', 'expected_cash' => 10, 'counted_cash' => 10]);

        $this->getJson('/api/v1/treasury/status')
            ->assertOk()
            ->assertJsonPath('data.today', '2026-11-06')
            ->assertJsonPath('data.current_business_date', '2026-11-06')
            ->assertJsonPath('data.last_closed_date', '2026-11-05')
            ->assertJsonPath('data.timezone', 'Africa/Cairo')
            ->assertJsonPath('data.working_hours_today.is_open', true)
            ->assertJsonPath('data.working_hours_today.close', '21:00')
            ->assertJsonPath('data.auto_close_at', '2026-11-06T19:30:00.000000Z')
            ->assertJsonPath('data.pending_count_dates', ['2026-11-04']);
    }

    public function test_status_gives_the_cash_on_hand_to_history_users_only(): void
    {
        CashClosing::factory()->create(['business_date' => '2026-11-05', 'expected_cash' => 200, 'counted_cash' => 180]);
        Payment::factory()->create(['amount' => 500, 'method' => 'cash']);
        Payment::factory()->create(['amount' => 300, 'method' => 'card']);
        CashMovement::factory()->create(['type' => CashMovementType::OWNER_WITHDRAWAL, 'amount' => 100]);

        $this->getJson('/api/v1/treasury/status')->assertJsonPath('data.cash_on_hand', '580.00');

        Sanctum::actingAs(User::factory()->receptionist()->create(['tenant_id' => $this->owner->tenant_id]));
        $this->getJson('/api/v1/treasury/status')->assertOk()->assertJsonMissingPath('data.cash_on_hand');
    }

    public function test_reception_lists_only_the_current_days_expenses(): void
    {
        $this->travelTo(Carbon::parse('2026-11-05 08:00:00', 'UTC'));
        $this->expense(ExpenseCategory::WATER, 40, PaymentMethod::CASH);
        $this->travelTo(Carbon::parse('2026-11-06 08:00:00', 'UTC'));
        $this->expense(ExpenseCategory::RENT, 70, PaymentMethod::CASH);

        $this->getJson('/api/v1/expenses?date_from=2026-11-01')->assertOk()->assertJsonCount(2, 'data.items');

        Sanctum::actingAs(User::factory()->receptionist()->create(['tenant_id' => $this->owner->tenant_id]));
        $this->getJson('/api/v1/expenses?date_from=2026-11-01')
            ->assertOk()
            ->assertJsonCount(1, 'data.items')
            ->assertJsonPath('data.items.0.amount', 70);
    }

    public function test_history_carries_cash_between_days_and_totals_the_range(): void
    {
        Payment::factory()->create(['business_date' => '2026-11-03', 'amount' => 40, 'method' => 'cash']);
        CashClosing::factory()->create([
            'business_date' => '2026-11-04',
            'opening_cash' => 0,
            'expected_cash' => 100,
            'counted_cash' => 90,
        ]);
        Payment::factory()->create(['business_date' => '2026-11-05', 'amount' => 60, 'method' => 'cash']);
        Payment::factory()->create(['business_date' => '2026-11-05', 'amount' => 25, 'method' => 'card']);

        $this->getJson('/api/v1/treasury/days?from=2026-11-01&to=2026-11-06')
            ->assertOk()
            ->assertJsonCount(3, 'data.days')
            ->assertJsonPath('data.days.0.business_date', '2026-11-03')
            ->assertJsonPath('data.days.0.status', 'closed')
            ->assertJsonPath('data.days.0.opening_cash', '0.00')
            ->assertJsonPath('data.days.0.expected_cash', '40.00')
            ->assertJsonPath('data.days.1.business_date', '2026-11-04')
            ->assertJsonPath('data.days.1.counted_cash', '90.00')
            ->assertJsonPath('data.days.1.difference', '-10.00')
            ->assertJsonPath('data.days.2.business_date', '2026-11-05')
            ->assertJsonPath('data.days.2.status', 'open')
            ->assertJsonPath('data.days.2.opening_cash', '90.00')
            ->assertJsonPath('data.days.2.expected_cash', '150.00')
            ->assertJsonPath('data.days.2.counted_cash', null)
            ->assertJsonPath('data.totals.payments.cash', '100.00')
            ->assertJsonPath('data.totals.payments.card', '25.00')
            ->assertJsonPath('data.totals.difference', '-10.00');
    }

    public function test_reception_reads_a_day_waiting_for_its_count_until_it_is_counted(): void
    {
        CashClosing::factory()->create(['business_date' => '2026-11-01', 'counted_cash' => 0]);
        CashClosing::factory()->create(['business_date' => '2026-11-05', 'expected_cash' => 80]);

        $receptionist = User::factory()->receptionist()->create(['tenant_id' => $this->owner->tenant_id]);
        Sanctum::actingAs($receptionist);

        $this->getJson('/api/v1/treasury/days/2026-11-05')
            ->assertOk()
            ->assertJsonPath('data.status', 'closed')
            ->assertJsonPath('data.blind', true)
            ->assertJsonMissingPath('data.closing.expected_cash')
            ->assertJsonMissingPath('data.opening_cash')
            ->assertJsonMissingPath('data.by_method');
        $this->getJson('/api/v1/treasury/days/2026-11-01')->assertForbidden();

        $this->postJson('/api/v1/treasury/days/2026-11-05/count', ['counted_cash' => 80])->assertOk();

        $this->getJson('/api/v1/treasury/days/2026-11-05')->assertForbidden();

        Sanctum::actingAs($this->owner);
        $this->getJson('/api/v1/treasury/days/2026-11-05')->assertOk();
        $this->getJson('/api/v1/treasury/days/2026-11-01')->assertOk();
    }

    public function test_access_and_input_rules(): void
    {
        $this->getJson('/api/v1/treasury/days/2026-02-30')->assertUnprocessable()->assertJsonValidationErrors(['date']);
        $this->getJson('/api/v1/treasury/days?from=2026-11-06&to=2026-11-01')->assertUnprocessable()->assertJsonValidationErrors(['to']);
        $this->getJson('/api/v1/treasury/days?from=2026-01-01&to=2026-06-30')->assertUnprocessable()->assertJsonValidationErrors(['to']);

        $receptionist = User::factory()->receptionist()->create(['tenant_id' => $this->owner->tenant_id]);
        Sanctum::actingAs($receptionist);

        $this->getJson('/api/v1/treasury/status')->assertOk();
        $this->getJson('/api/v1/treasury/days/2026-11-06')->assertOk();
        $this->getJson('/api/v1/treasury/days/2026-11-01')->assertForbidden();
        $this->getJson('/api/v1/treasury/days?from=2026-11-01&to=2026-11-06')->assertForbidden();

        $doctor = User::factory()->doctor()->create(['tenant_id' => $this->owner->tenant_id]);
        Sanctum::actingAs($doctor);

        $this->getJson('/api/v1/treasury/status')->assertForbidden();
        $this->getJson('/api/v1/treasury/days/2026-11-06')->assertForbidden();
    }

    private function expense(ExpenseCategory $category, int $amount, PaymentMethod $method): void
    {
        Expense::query()->create([
            'category' => $category,
            'title' => ucfirst($category->value),
            'amount' => $amount,
            'method' => $method,
            'created_by' => $this->owner->id,
        ]);
    }
}
