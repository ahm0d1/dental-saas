<?php

namespace Tests\Feature\Treasury;

use App\Enums\InvoiceStatus;
use App\Enums\UserRole;
use App\Models\CashMovement;
use App\Models\Invoice;
use App\Models\Payment;
use App\Models\User;
use Illuminate\Support\Carbon;
use Laravel\Sanctum\Sanctum;
use Tests\TestCase;

class TreasuryAuditTrailTest extends TestCase
{
    private const DAY = '2026-11-06';

    private User $owner;

    protected function setUp(): void
    {
        parent::setUp();

        $this->owner = $this->actingAsTenantUser(role: UserRole::OWNER);

        // 10:00 in Cairo on Nov 6.
        $this->travelTo(Carbon::parse('2026-11-06 08:00:00', 'UTC'));
    }

    public function test_deleted_rows_stay_visible_with_who_deleted_them(): void
    {
        $invoice = Invoice::factory()->create(['total_amount' => 100, 'status' => InvoiceStatus::PARTIAL]);
        $kept = Payment::factory()->create(['invoice_id' => $invoice->id, 'amount' => 30, 'method' => 'cash']);
        $payment = Payment::factory()->create(['invoice_id' => $invoice->id, 'amount' => 50, 'method' => 'cash']);
        $expenseId = $this->postJson('/api/v1/expenses', ['category' => 'rent', 'amount' => 100])->assertCreated()->json('data.id');
        $movement = CashMovement::factory()->create(['created_by' => $this->owner->id]);

        $this->travel(5)->minutes();
        $this->deleteJson("/api/v1/invoices/{$invoice->id}/payments/{$payment->id}")->assertSuccessful();
        $this->deleteJson("/api/v1/expenses/{$expenseId}")->assertSuccessful();
        $this->deleteJson("/api/v1/treasury/cash-movements/{$movement->id}")->assertSuccessful();

        $day = $this->getJson('/api/v1/treasury/days/'.self::DAY)
            ->assertOk()
            ->assertJsonPath('data.cash.payments', '30.00')
            ->assertJsonCount(1, 'data.transactions')
            ->assertJsonPath('data.transactions.0.id', $kept->id)
            ->assertJsonMissingPath('data.transactions.0.deleted_at')
            ->assertJsonCount(3, 'data.deleted_transactions')
            ->json('data.deleted_transactions');

        $this->assertEqualsCanonicalizing(['payment', 'expense', 'movement'], array_column($day, 'kind'));
        foreach ($day as $row) {
            $this->assertSame($this->owner->id, $row['deleted_by']['id']);
            $this->assertNotNull($row['deleted_at']);
        }
    }

    public function test_blind_users_do_not_get_deleted_rows_or_earlier_closings(): void
    {
        Payment::factory()->create(['amount' => 50, 'method' => 'cash']);

        Sanctum::actingAs(User::factory()->receptionist()->create(['tenant_id' => $this->owner->tenant_id]));

        $this->getJson('/api/v1/treasury/days/'.self::DAY)
            ->assertOk()
            ->assertJsonPath('data.blind', true)
            ->assertJsonMissingPath('data.deleted_transactions')
            ->assertJsonMissingPath('data.earlier_closings');
    }

    public function test_reopen_keeps_the_earlier_closing(): void
    {
        Payment::factory()->create(['amount' => 400, 'method' => 'cash']);
        $this->postJson('/api/v1/treasury/days/'.self::DAY.'/close', ['counted_cash' => 390, 'notes' => 'Short 10'])->assertOk();
        $this->postJson('/api/v1/treasury/days/'.self::DAY.'/review', ['note' => 'Checked'])->assertOk();

        $this->travel(10)->minutes();
        $this->deleteJson('/api/v1/treasury/days/'.self::DAY.'/close')
            ->assertOk()
            ->assertJsonPath('data.status', 'open')
            ->assertJsonPath('data.closing', null)
            ->assertJsonCount(1, 'data.earlier_closings')
            ->assertJsonPath('data.earlier_closings.0.expected_cash', '400.00')
            ->assertJsonPath('data.earlier_closings.0.counted_cash', '390.00')
            ->assertJsonPath('data.earlier_closings.0.difference', '-10.00')
            ->assertJsonPath('data.earlier_closings.0.notes', 'Short 10')
            ->assertJsonPath('data.earlier_closings.0.counted_by.id', $this->owner->id)
            ->assertJsonPath('data.earlier_closings.0.reviewed_by.id', $this->owner->id)
            ->assertJsonPath('data.earlier_closings.0.review_note', 'Checked')
            ->assertJsonPath('data.earlier_closings.0.reopened_by.id', $this->owner->id);

        $this->postJson('/api/v1/treasury/days/'.self::DAY.'/close', ['counted_cash' => 400])->assertOk();
        $this->travel(10)->minutes();
        $this->deleteJson('/api/v1/treasury/days/'.self::DAY.'/close')
            ->assertOk()
            ->assertJsonCount(2, 'data.earlier_closings')
            ->assertJsonPath('data.earlier_closings.0.counted_cash', '400.00')
            ->assertJsonPath('data.earlier_closings.0.difference', '0.00')
            ->assertJsonPath('data.earlier_closings.1.counted_cash', '390.00');
    }
}
