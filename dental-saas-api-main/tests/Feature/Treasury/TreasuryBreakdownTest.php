<?php

namespace Tests\Feature\Treasury;

use App\Enums\InvoiceStatus;
use App\Enums\UserRole;
use App\Models\CashClosing;
use App\Models\CashHandover;
use App\Models\Invoice;
use App\Models\User;
use Illuminate\Support\Carbon;
use Laravel\Sanctum\Sanctum;
use Tests\TestCase;

class TreasuryBreakdownTest extends TestCase
{
    private const DAY = '2026-11-06';

    public function test_the_owner_sees_each_person_and_each_hand_over_period(): void
    {
        $owner = $this->actingAsTenantUser(role: UserRole::OWNER);
        $this->travelTo(Carbon::parse('2026-11-06 08:00:00', 'UTC'));
        CashClosing::factory()->create(['business_date' => '2026-11-05', 'expected_cash' => 200, 'counted_cash' => 200]);
        $invoice = Invoice::factory()->create(['total_amount' => 2000, 'status' => InvoiceStatus::UNPAID]);
        $payments = "/api/v1/invoices/{$invoice->id}/payments";

        $morning = User::factory()->receptionist()->create(['tenant_id' => $owner->tenant_id]);
        $evening = User::factory()->receptionist()->create(['tenant_id' => $owner->tenant_id]);

        Sanctum::actingAs($morning);
        $this->postJson($payments, ['amount' => 500, 'method' => 'cash'])->assertCreated();
        $this->postJson($payments, ['amount' => 300, 'method' => 'card'])->assertCreated();

        Sanctum::actingAs($owner);
        $this->postJson($payments, ['amount' => 100, 'deduct_amount' => 50, 'deduct_reason' => 'Discount', 'method' => 'cash'])
            ->assertCreated();

        Sanctum::actingAs($morning);
        $this->postJson('/api/v1/treasury/handovers', ['counted_cash' => 780])->assertCreated();

        $this->travel(10)->minutes();
        Sanctum::actingAs($evening);
        $this->postJson('/api/v1/treasury/handovers/'.CashHandover::query()->value('id').'/receive', ['counted_cash' => 790])
            ->assertOk();

        $this->travel(1)->hours();
        $this->postJson($payments, ['amount' => 200, 'method' => 'cash'])->assertCreated();
        $this->postJson('/api/v1/treasury/cash-movements', ['type' => 'cash_in', 'amount' => 50, 'notes' => 'Change'])
            ->assertCreated();

        $this->getJson('/api/v1/treasury/days/'.self::DAY)
            ->assertOk()
            ->assertJsonMissingPath('data.by_user')
            ->assertJsonMissingPath('data.periods');

        Sanctum::actingAs($owner);
        $this->postJson('/api/v1/treasury/days/'.self::DAY.'/close', ['counted_cash' => 1020, 'notes' => 'Short 30'])->assertOk();

        $day = $this->getJson('/api/v1/treasury/days/'.self::DAY)
            ->assertOk()
            ->assertJsonPath('data.periods.0.holder.id', $morning->id)
            ->assertJsonPath('data.periods.0.ends_with', 'handover')
            ->assertJsonPath('data.periods.0.opening', '200.00')
            ->assertJsonPath('data.periods.0.expected', '800.00')
            ->assertJsonPath('data.periods.0.counted', '780.00')
            ->assertJsonPath('data.periods.0.difference', '-20.00')
            ->assertJsonPath('data.periods.1.holder.id', $evening->id)
            ->assertJsonPath('data.periods.1.ends_with', 'day_close')
            ->assertJsonPath('data.periods.1.opening', '790.00')
            ->assertJsonPath('data.periods.1.expected', '1040.00')
            ->assertJsonPath('data.periods.1.counted', '1020.00')
            ->assertJsonPath('data.periods.1.difference', '-20.00');

        $byUser = collect($day->json('data.by_user'))->keyBy('user.id');
        $this->assertSame('500.00', $byUser[$morning->id]['payments']['cash']);
        $this->assertSame('300.00', $byUser[$morning->id]['payments']['card']);
        $this->assertSame('500.00', $byUser[$morning->id]['cash_net']);
        $this->assertSame('200.00', $byUser[$evening->id]['payments']['cash']);
        $this->assertSame('50.00', $byUser[$evening->id]['movements_in']);
        $this->assertSame('250.00', $byUser[$evening->id]['cash_net']);
        $this->assertSame('50.00', $byUser[$owner->id]['deductions']);

        $deducted = collect($day->json('data.transactions'))->firstWhere('deduct_amount', '50.00');
        $this->assertNotNull($deducted);
        $this->assertSame('Discount', $deducted['deduct_reason']);
        $this->assertSame($owner->id, $deducted['user']['id']);
    }

    public function test_a_day_without_hand_overs_is_one_period(): void
    {
        $owner = $this->actingAsTenantUser(role: UserRole::OWNER);
        $this->travelTo(Carbon::parse('2026-11-06 08:00:00', 'UTC'));
        $invoice = Invoice::factory()->create(['total_amount' => 500, 'status' => InvoiceStatus::UNPAID]);
        $this->postJson("/api/v1/invoices/{$invoice->id}/payments", ['amount' => 120, 'method' => 'cash'])->assertCreated();

        $this->getJson('/api/v1/treasury/days/'.self::DAY)
            ->assertOk()
            ->assertJsonCount(1, 'data.periods')
            ->assertJsonPath('data.periods.0.holder', null)
            ->assertJsonPath('data.periods.0.ends_with', 'open')
            ->assertJsonPath('data.periods.0.expected', '120.00')
            ->assertJsonPath('data.periods.0.counted', null)
            ->assertJsonPath('data.by_user.0.user.id', $owner->id);
    }
}
