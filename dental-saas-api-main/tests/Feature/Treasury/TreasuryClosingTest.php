<?php

namespace Tests\Feature\Treasury;

use App\Enums\AuditAction;
use App\Enums\CashMovementType;
use App\Enums\InvoiceStatus;
use App\Enums\UserRole;
use App\Models\AuditLog;
use App\Models\CashClosing;
use App\Models\CashMovement;
use App\Models\Invoice;
use App\Models\Payment;
use App\Models\User;
use App\Support\Tenancy\CurrentTenant;
use Illuminate\Database\Eloquent\Builder;
use Illuminate\Support\Carbon;
use Laravel\Sanctum\Sanctum;
use Tests\TestCase;

class TreasuryClosingTest extends TestCase
{
    private User $owner;

    protected function setUp(): void
    {
        parent::setUp();

        $this->owner = $this->actingAsTenantUser(role: UserRole::OWNER);

        // 10:00 in Cairo on Nov 6; default hours 09:00-21:00, auto close at 21:30 (19:30 UTC).
        $this->travelTo(Carbon::parse('2026-11-06 08:00:00', 'UTC'));
    }

    public function test_manual_close_snapshots_the_day_and_new_rows_go_to_the_next_day(): void
    {
        Payment::factory()->create(['amount' => 500, 'method' => 'cash']);
        CashMovement::factory()->create(['type' => CashMovementType::BANK_DEPOSIT, 'amount' => 100, 'created_by' => $this->owner->id]);

        $receptionist = $this->receptionist();

        // 20:45 in Cairo: inside the 30 minutes before the 21:00 closing time.
        $this->travelTo(Carbon::parse('2026-11-06 18:45:00', 'UTC'));

        $this->postJson('/api/v1/treasury/days/2026-11-06/close', ['counted_cash' => 400])
            ->assertOk()
            ->assertJsonPath('data.status', 'closed')
            ->assertJsonPath('data.blind', true)
            ->assertJsonMissingPath('data.closing.expected_cash')
            ->assertJsonPath('data.closing.auto_closed', false)
            ->assertJsonPath('data.closing.closed_by.id', $receptionist->id)
            ->assertJsonPath('data.closing.counted_cash', '400.00');

        Sanctum::actingAs($this->owner);
        $this->getJson('/api/v1/treasury/days/2026-11-06')
            ->assertJsonPath('data.blind', false)
            ->assertJsonPath('data.closing.expected_cash', '400.00');
        Sanctum::actingAs($receptionist);

        $this->getJson('/api/v1/treasury/status')
            ->assertOk()
            ->assertJsonPath('data.current_business_date', '2026-11-07')
            ->assertJsonPath('data.last_closed_date', '2026-11-06')
            ->assertJsonPath('data.pending_count_dates', []);

        $invoice = Invoice::factory()->create(['total_amount' => 100, 'status' => InvoiceStatus::UNPAID]);
        $this->postJson("/api/v1/invoices/{$invoice->id}/payments", ['amount' => 20, 'method' => 'cash'])
            ->assertCreated()
            ->assertJsonPath('data.business_date', '2026-11-07');

        $this->postJson('/api/v1/treasury/days/2026-11-06/close')
            ->assertUnprocessable()
            ->assertJsonValidationErrors(['business_date']);
    }

    public function test_reception_counts_blind_and_the_count_is_recorded_once(): void
    {
        Payment::factory()->create(['amount' => 400, 'method' => 'cash']);
        $receptionist = $this->receptionist();

        $this->postJson('/api/v1/treasury/days/2026-11-06/count', ['counted_cash' => '400.00'])
            ->assertUnprocessable()
            ->assertJsonValidationErrors(['business_date']);

        Sanctum::actingAs($this->owner);
        $this->postJson('/api/v1/treasury/days/2026-11-06/close')->assertOk();
        Sanctum::actingAs($receptionist);

        $this->postJson('/api/v1/treasury/days/2026-11-06/count', ['counted_cash' => '390.00'])
            ->assertOk()
            ->assertJsonPath('data.closing.counted_cash', '390.00')
            ->assertJsonMissingPath('data.closing.difference')
            ->assertJsonMissingPath('data.closing.expected_cash')
            ->assertJsonMissingPath('data.cash');

        $this->postJson('/api/v1/treasury/days/2026-11-06/count', ['counted_cash' => '400.00'])
            ->assertUnprocessable()
            ->assertJsonValidationErrors(['business_date']);

        $this->getJson('/api/v1/treasury/status')->assertJsonPath('data.pending_count_dates', []);

        Sanctum::actingAs($this->owner);
        $this->getJson('/api/v1/treasury/days/2026-11-06')
            ->assertJsonPath('data.closing.counted_cash', '390.00')
            ->assertJsonPath('data.closing.difference', '-10.00')
            ->assertJsonPath('data.closing.counted_by.id', $receptionist->id);
    }

    public function test_someone_who_sees_the_difference_must_explain_it(): void
    {
        Payment::factory()->create(['amount' => 400, 'method' => 'cash']);
        $this->postJson('/api/v1/treasury/days/2026-11-06/close')->assertOk();

        $this->postJson('/api/v1/treasury/days/2026-11-06/count', ['counted_cash' => '390.00'])
            ->assertUnprocessable()
            ->assertJsonValidationErrors(['notes']);

        $this->postJson('/api/v1/treasury/days/2026-11-06/count', ['counted_cash' => '390.00', 'notes' => 'Short 10'])
            ->assertOk()
            ->assertJsonPath('data.closing.difference', '-10.00');
    }

    public function test_manual_close_can_carry_the_count(): void
    {
        Payment::factory()->create(['amount' => 250, 'method' => 'cash']);

        $this->postJson('/api/v1/treasury/days/2026-11-06/close', ['counted_cash' => 250])
            ->assertOk()
            ->assertJsonPath('data.closing.counted_cash', '250.00')
            ->assertJsonPath('data.closing.difference', '0.00');
    }

    public function test_a_closed_day_cannot_be_edited(): void
    {
        $invoice = Invoice::factory()->create(['total_amount' => 100, 'status' => InvoiceStatus::PARTIAL]);
        $payment = Payment::factory()->create(['invoice_id' => $invoice->id, 'amount' => 50]);
        $expenseId = $this->postJson('/api/v1/expenses', ['category' => 'rent', 'amount' => 100])->assertCreated()->json('data.id');
        $movement = CashMovement::factory()->create(['created_by' => $this->owner->id]);

        $this->postJson('/api/v1/treasury/days/2026-11-06/close')->assertOk();

        $this->putJson("/api/v1/invoices/{$invoice->id}/payments/{$payment->id}", ['notes' => 'x'])
            ->assertUnprocessable()
            ->assertJsonValidationErrors(['business_date']);
        $this->deleteJson("/api/v1/invoices/{$invoice->id}/payments/{$payment->id}")
            ->assertUnprocessable()
            ->assertJsonValidationErrors(['business_date']);
        $this->deleteJson("/api/v1/expenses/{$expenseId}")
            ->assertUnprocessable()
            ->assertJsonValidationErrors(['business_date']);
        $this->deleteJson("/api/v1/treasury/cash-movements/{$movement->id}")
            ->assertUnprocessable()
            ->assertJsonValidationErrors(['business_date']);

        $this->assertNotSoftDeleted('payments', ['id' => $payment->id]);
    }

    public function test_auto_close_runs_after_hours_and_only_on_days_with_activity(): void
    {
        Payment::factory()->create(['amount' => 200, 'method' => 'cash']);

        $this->travelTo(Carbon::parse('2026-11-06 19:29:00', 'UTC'));
        $this->runAutoClose();
        $this->assertSame(0, $this->closings()->count());

        $this->travelTo(Carbon::parse('2026-11-06 19:31:00', 'UTC'));
        $this->runAutoClose();

        $closing = $this->closings()->firstOrFail();
        $this->assertSame('2026-11-06', $closing->business_date->format('Y-m-d'));
        $this->assertTrue($closing->auto_closed);
        $this->assertNull($closing->closed_by);
        $this->assertSame('200.00', (string) $closing->expected_cash);

        $this->travelTo(Carbon::parse('2026-11-07 19:31:00', 'UTC'));
        $this->runAutoClose();
        $this->assertSame(1, $this->closings()->count());
    }

    public function test_reopened_day_stays_open_until_it_is_closed_by_hand(): void
    {
        Payment::factory()->create(['amount' => 200, 'method' => 'cash']);
        $this->postJson('/api/v1/treasury/days/2026-11-06/close')->assertOk();

        $this->deleteJson('/api/v1/treasury/days/2026-11-06/close')
            ->assertOk()
            ->assertJsonPath('data.status', 'open');

        $this->travelTo(Carbon::parse('2026-11-06 19:31:00', 'UTC'));
        $this->runAutoClose();
        $this->getJson('/api/v1/treasury/days/2026-11-06')->assertJsonPath('data.status', 'open');

        $this->travelTo(Carbon::parse('2026-11-07 08:00:00', 'UTC'));
        Payment::factory()->create(['amount' => 30, 'method' => 'cash']);

        // The later day waits too: closing it would close the reopened day automatically.
        $this->travelTo(Carbon::parse('2026-11-07 19:31:00', 'UTC'));
        $this->runAutoClose();
        $this->getJson('/api/v1/treasury/days/2026-11-06')->assertJsonPath('data.status', 'open');
        $this->getJson('/api/v1/treasury/days/2026-11-07')->assertJsonPath('data.status', 'open');

        $this->postJson('/api/v1/treasury/days/2026-11-07/close')
            ->assertUnprocessable()
            ->assertJsonValidationErrors(['business_date'])
            ->assertJsonFragment(['business_date' => [__('treasury.reopened_day_open', ['date' => '2026-11-06'])]]);
        $this->assertSame(0, $this->closings()->whereNull('reopened_at')->count());

        $this->postJson('/api/v1/treasury/days/2026-11-06/close', ['counted_cash' => 200])
            ->assertOk()
            ->assertJsonPath('data.closing.auto_closed', false)
            ->assertJsonPath('data.closing.counted_cash', '200.00');

        $this->travelTo(Carbon::parse('2026-11-08 19:31:00', 'UTC'));
        $this->runAutoClose();
        $this->getJson('/api/v1/treasury/days/2026-11-07')
            ->assertJsonPath('data.status', 'closed')
            ->assertJsonPath('data.closing.auto_closed', true)
            ->assertJsonPath('data.opening_cash', '200.00')
            ->assertJsonPath('data.cash.expected', '230.00');
        $this->getJson('/api/v1/treasury/status')->assertJsonPath('data.pending_count_dates', ['2026-11-07']);
    }

    public function test_a_reopened_day_left_without_money_rows_still_holds_back_later_days(): void
    {
        $payment = Payment::factory()->create(['amount' => 200, 'method' => 'cash']);
        $this->postJson('/api/v1/treasury/days/2026-11-06/close')->assertOk();
        $this->deleteJson('/api/v1/treasury/days/2026-11-06/close')->assertOk();
        // The fix on the reopened day removed its only payment.
        $payment->delete();

        $this->travelTo(Carbon::parse('2026-11-07 08:00:00', 'UTC'));
        Payment::factory()->create(['amount' => 30, 'method' => 'cash']);
        $this->travelTo(Carbon::parse('2026-11-07 19:31:00', 'UTC'));
        $this->runAutoClose();

        $this->getJson('/api/v1/treasury/days/2026-11-07')->assertJsonPath('data.status', 'open');
        $this->getJson('/api/v1/treasury/days/2026-11-06')->assertJsonPath('data.status', 'open');
    }

    public function test_auto_close_is_in_the_audit_log_as_a_system_action(): void
    {
        Payment::factory()->create(['amount' => 300, 'method' => 'cash']);

        $this->travelTo(Carbon::parse('2026-11-06 20:00:00', 'UTC'));
        $this->runAutoClose();

        $closing = $this->closings()->where('business_date', '2026-11-06')->firstOrFail();
        $log = AuditLog::query()->where('auditable_id', $closing->id)->sole();
        $this->assertNull($log->user_id);
        $this->assertSame(AuditAction::CREATED, $log->action);
        $this->assertSame($this->owner->tenant_id, $log->tenant_id);
        $this->assertSame('300.00', $log->new_values['expected_cash']);
    }

    public function test_auto_close_closes_every_ended_day_in_order(): void
    {
        Payment::factory()->create(['amount' => 200, 'method' => 'cash']);
        $this->travelTo(Carbon::parse('2026-11-07 08:00:00', 'UTC'));
        Payment::factory()->create(['amount' => 30, 'method' => 'cash']);

        // The scheduler did not run on Nov 6; both days close on the next run, each with its own snapshot.
        $this->travelTo(Carbon::parse('2026-11-07 19:31:00', 'UTC'));
        $this->runAutoClose();

        $closings = $this->closings()->orderBy('business_date')->get();
        $this->assertSame(['2026-11-06', '2026-11-07'], $closings->map(fn (CashClosing $c): string => $c->business_date->format('Y-m-d'))->all());
        $this->assertSame(['0.00', '200.00'], $closings->map(fn (CashClosing $c): string => (string) $c->opening_cash)->all());
        $this->assertSame(['200.00', '230.00'], $closings->map(fn (CashClosing $c): string => (string) $c->expected_cash)->all());
        $this->assertTrue($closings->every(fn (CashClosing $c): bool => $c->auto_closed));
    }

    public function test_closing_a_day_by_hand_first_closes_earlier_open_days(): void
    {
        Payment::factory()->create(['amount' => 200, 'method' => 'cash']);
        $this->travelTo(Carbon::parse('2026-11-07 08:00:00', 'UTC'));
        Payment::factory()->create(['amount' => 50, 'method' => 'cash']);

        $this->postJson('/api/v1/treasury/days/2026-11-07/close')
            ->assertOk()
            ->assertJsonPath('data.opening_cash', '200.00')
            ->assertJsonPath('data.closing.expected_cash', '250.00')
            ->assertJsonPath('data.closing.closed_by.id', $this->owner->id);

        $this->getJson('/api/v1/treasury/days/2026-11-06')
            ->assertJsonPath('data.status', 'closed')
            ->assertJsonPath('data.closing.auto_closed', true)
            ->assertJsonPath('data.closing.closed_by', null)
            ->assertJsonPath('data.closing.expected_cash', '200.00');
    }

    public function test_reception_closes_only_near_closing_time_and_with_the_count(): void
    {
        Payment::factory()->create(['amount' => 300, 'method' => 'cash']);
        $receptionist = $this->receptionist();

        $this->getJson('/api/v1/treasury/status')
            ->assertJsonPath('data.reception_close_from', '2026-11-06T18:30:00.000000Z');

        // 10:00 in Cairo: too early, even with the count.
        $this->postJson('/api/v1/treasury/days/2026-11-06/close', ['counted_cash' => 300])
            ->assertUnprocessable()
            ->assertJsonValidationErrors(['business_date']);

        // 20:30 in Cairo: the window is open, but the count is required.
        $this->travelTo(Carbon::parse('2026-11-06 18:30:00', 'UTC'));
        $this->postJson('/api/v1/treasury/days/2026-11-06/close')
            ->assertUnprocessable()
            ->assertJsonValidationErrors(['counted_cash']);

        $this->postJson('/api/v1/treasury/days/2026-11-06/close', ['counted_cash' => 290])
            ->assertOk()
            ->assertJsonPath('data.closing.counted_cash', '290.00')
            ->assertJsonPath('data.closing.counted_by.id', $receptionist->id)
            ->assertJsonMissingPath('data.closing.difference');

        Sanctum::actingAs($this->owner);
        $this->getJson('/api/v1/treasury/days/2026-11-06')->assertJsonPath('data.closing.difference', '-10.00');
    }

    public function test_only_the_last_closed_day_can_be_reopened(): void
    {
        CashClosing::factory()->create(['business_date' => '2026-11-04']);
        CashClosing::factory()->create(['business_date' => '2026-11-05']);

        $this->deleteJson('/api/v1/treasury/days/2026-11-04/close')
            ->assertUnprocessable()
            ->assertJsonValidationErrors(['business_date']);

        $this->deleteJson('/api/v1/treasury/days/2026-11-05/close')->assertOk();
    }

    public function test_access_rules(): void
    {
        $this->postJson('/api/v1/treasury/days/2026-11-07/close')
            ->assertUnprocessable()
            ->assertJsonValidationErrors(['business_date']);

        CashClosing::factory()->create(['business_date' => '2026-11-03', 'expected_cash' => 75]);

        $this->receptionist();
        $this->postJson('/api/v1/treasury/days/2026-11-01/close')->assertForbidden();
        $this->deleteJson('/api/v1/treasury/days/2026-11-03/close')->assertForbidden();
        $this->postJson('/api/v1/treasury/days/2026-11-03/count', ['counted_cash' => 75])->assertOk();

        Sanctum::actingAs(User::factory()->doctor()->create(['tenant_id' => $this->owner->tenant_id]));
        $this->postJson('/api/v1/treasury/days/2026-11-06/close')->assertForbidden();
    }

    private function receptionist(): User
    {
        $receptionist = User::factory()->receptionist()->create(['tenant_id' => $this->owner->tenant_id]);
        Sanctum::actingAs($receptionist);

        return $receptionist;
    }

    /**
     * The command clears the tenant context when it finishes, so it is set again for the test.
     */
    private function runAutoClose(): void
    {
        $this->artisan('treasury:auto-close')->assertSuccessful()->run();

        app(CurrentTenant::class)->set($this->owner->tenant_id);
    }

    /**
     * @return Builder<CashClosing>
     */
    private function closings(): Builder
    {
        return CashClosing::query();
    }
}
