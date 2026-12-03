<?php

namespace Tests\Feature\Treasury;

use App\Enums\InvoiceStatus;
use App\Enums\UserRole;
use App\Models\CashClosing;
use App\Models\CashHandover;
use App\Models\CashMovement;
use App\Models\Invoice;
use App\Models\Payment;
use App\Models\User;
use Illuminate\Support\Carbon;
use Laravel\Sanctum\Sanctum;
use Tests\TestCase;

class CashHandoverTest extends TestCase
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

    public function test_both_sides_count_blind_and_the_owner_sees_each_difference(): void
    {
        CashClosing::factory()->create(['business_date' => '2026-11-05', 'expected_cash' => 200, 'counted_cash' => 200]);
        Payment::factory()->create(['amount' => 500, 'method' => 'cash']);
        Payment::factory()->create(['amount' => 300, 'method' => 'card']);

        $morning = $this->receptionist();
        $this->postJson('/api/v1/treasury/handovers', ['counted_cash' => '680.00', 'notes' => 'Handed 680'])
            ->assertCreated()
            ->assertJsonPath('data.status', 'pending')
            ->assertJsonPath('data.handed_by.id', $morning->id)
            ->assertJsonMissingPath('data.expected_cash')
            ->assertJsonMissingPath('data.handed_cash')
            ->assertJsonMissingPath('data.notes');

        $this->getJson('/api/v1/treasury/status')->assertJsonPath('data.pending_handover.handed_by.id', $morning->id);

        $this->travel(30)->minutes();
        Payment::factory()->create(['amount' => 100, 'method' => 'cash']);
        $this->travel(5)->minutes();

        $evening = $this->receptionist();
        $handoverId = CashHandover::query()->value('id');
        $this->postJson("/api/v1/treasury/handovers/{$handoverId}/receive", ['counted_cash' => '790.00'])
            ->assertOk()
            ->assertJsonPath('data.status', 'received')
            ->assertJsonPath('data.received_by.id', $evening->id)
            ->assertJsonMissingPath('data.received_expected')
            ->assertJsonMissingPath('data.receive_difference');

        $this->getJson('/api/v1/treasury/status')->assertJsonPath('data.pending_handover', null);
        $this->getJson('/api/v1/treasury/days/'.self::DAY)
            ->assertJsonPath('data.handovers.0.status', 'received')
            ->assertJsonMissingPath('data.handovers.0.handed_cash');

        Sanctum::actingAs($this->owner);
        $this->getJson('/api/v1/treasury/days/'.self::DAY)
            ->assertOk()
            ->assertJsonPath('data.handovers.0.expected_cash', '700.00')
            ->assertJsonPath('data.handovers.0.handed_cash', '680.00')
            ->assertJsonPath('data.handovers.0.handover_difference', '-20.00')
            ->assertJsonPath('data.handovers.0.notes', 'Handed 680')
            ->assertJsonPath('data.handovers.0.received_expected', '780.00')
            ->assertJsonPath('data.handovers.0.received_cash', '790.00')
            ->assertJsonPath('data.handovers.0.receive_difference', '10.00');
    }

    public function test_the_next_hand_over_starts_from_what_was_received(): void
    {
        Payment::factory()->create(['amount' => 500, 'method' => 'cash']);

        $this->receptionist();
        $this->postJson('/api/v1/treasury/handovers', ['counted_cash' => 500])->assertCreated();
        $first = CashHandover::query()->value('id');

        $this->travel(10)->minutes();
        $this->receptionist();
        $this->postJson("/api/v1/treasury/handovers/{$first}/receive", ['counted_cash' => 490])->assertOk();

        $this->travel(2)->hours();
        Payment::factory()->create(['amount' => 60, 'method' => 'cash']);
        $this->travel(1)->minutes();
        $this->postJson('/api/v1/treasury/handovers', ['counted_cash' => 550])->assertCreated();

        $second = CashHandover::query()->whereNull('received_at')->firstOrFail();
        $this->assertSame('550.00', $second->expected_cash);
    }

    public function test_hand_over_rules(): void
    {
        $morning = $this->receptionist();
        $this->postJson('/api/v1/treasury/handovers', ['counted_cash' => 0])->assertCreated();
        $handoverId = CashHandover::query()->value('id');

        $this->postJson('/api/v1/treasury/handovers', ['counted_cash' => 0])
            ->assertUnprocessable()
            ->assertJsonValidationErrors(['handover']);

        $this->postJson("/api/v1/treasury/handovers/{$handoverId}/receive", ['counted_cash' => 0])
            ->assertUnprocessable()
            ->assertJsonValidationErrors(['handover']);

        $this->postJson('/api/v1/treasury/handovers', ['counted_cash' => '-1'])
            ->assertUnprocessable()
            ->assertJsonValidationErrors(['counted_cash']);

        Sanctum::actingAs(User::factory()->doctor()->create(['tenant_id' => $this->owner->tenant_id]));
        $this->postJson("/api/v1/treasury/handovers/{$handoverId}/receive", ['counted_cash' => 0])->assertForbidden();

        $this->receptionist();
        $this->postJson("/api/v1/treasury/handovers/{$handoverId}/receive", ['counted_cash' => 0])->assertOk();
        $this->postJson("/api/v1/treasury/handovers/{$handoverId}/receive", ['counted_cash' => 0])
            ->assertUnprocessable()
            ->assertJsonValidationErrors(['handover']);

        $this->assertNotSame($morning->id, CashHandover::query()->value('received_by'));
    }

    public function test_a_hand_over_of_a_closed_day_cannot_be_received(): void
    {
        $this->receptionist();
        $this->postJson('/api/v1/treasury/handovers', ['counted_cash' => 0])->assertCreated();
        $handoverId = CashHandover::query()->value('id');

        Sanctum::actingAs($this->owner);
        $this->postJson('/api/v1/treasury/days/'.self::DAY.'/close')->assertOk();

        $this->receptionist();
        $this->postJson("/api/v1/treasury/handovers/{$handoverId}/receive", ['counted_cash' => 0])
            ->assertUnprocessable()
            ->assertJsonValidationErrors(['handover']);
    }

    public function test_only_whoever_received_the_drawer_hands_it_over_next(): void
    {
        $morning = $this->receptionist();
        $this->getJson('/api/v1/treasury/status')->assertJsonPath('data.drawer_holder', null);
        $this->postJson('/api/v1/treasury/handovers', ['counted_cash' => 0])->assertCreated();

        $this->travel(10)->minutes();
        $evening = User::factory()->receptionist()->create(['tenant_id' => $this->owner->tenant_id, 'name' => 'Nada']);
        Sanctum::actingAs($evening);
        $this->postJson('/api/v1/treasury/handovers/'.CashHandover::query()->value('id').'/receive', ['counted_cash' => 0])->assertOk();
        $this->getJson('/api/v1/treasury/status')->assertJsonPath('data.drawer_holder.id', $evening->id);

        Sanctum::actingAs($morning);
        $this->withHeader('Accept-Language', 'en')
            ->postJson('/api/v1/treasury/handovers', ['counted_cash' => 0])
            ->assertUnprocessable()
            ->assertJsonPath('errors.handover.0', 'Only Nada, who holds the drawer now, can hand it over.');

        $this->receptionist();
        $this->postJson('/api/v1/treasury/handovers', ['counted_cash' => 0])
            ->assertUnprocessable()
            ->assertJsonValidationErrors(['handover']);

        Sanctum::actingAs($evening);
        $this->postJson('/api/v1/treasury/handovers', ['counted_cash' => 0])->assertCreated();
    }

    public function test_an_owner_fix_to_a_payment_recomputes_the_hand_over_and_clears_its_review(): void
    {
        $invoice = Invoice::factory()->create(['total_amount' => 2000, 'status' => InvoiceStatus::PARTIAL]);
        // Typed 500 for a 50 cash payment.
        $typo = Payment::factory()->create(['invoice_id' => $invoice->id, 'amount' => 500, 'method' => 'cash']);

        $this->travel(5)->minutes();
        $this->receptionist();
        $this->postJson('/api/v1/treasury/handovers', ['counted_cash' => 50])->assertCreated();
        $handoverId = CashHandover::query()->value('id');

        $this->travel(5)->minutes();
        $between = Payment::factory()->create(['invoice_id' => $invoice->id, 'amount' => 100, 'method' => 'cash']);
        $this->travel(5)->minutes();
        $this->receptionist();
        $this->postJson("/api/v1/treasury/handovers/{$handoverId}/receive", ['counted_cash' => 150])->assertOk();

        Sanctum::actingAs($this->owner);
        $this->postJson("/api/v1/treasury/handovers/{$handoverId}/review", ['note' => 'Short 450?'])->assertOk();

        $this->putJson("/api/v1/invoices/{$invoice->id}/payments/{$typo->id}", ['amount' => 50])->assertOk();
        $this->deleteJson("/api/v1/invoices/{$invoice->id}/payments/{$between->id}")->assertOk();

        $this->getJson('/api/v1/treasury/days/'.self::DAY)
            ->assertJsonPath('data.handovers.0.expected_cash', '50.00')
            ->assertJsonPath('data.handovers.0.handover_difference', '0.00')
            ->assertJsonPath('data.handovers.0.received_expected', '50.00')
            ->assertJsonPath('data.handovers.0.receive_difference', '100.00')
            ->assertJsonPath('data.handovers.0.reviewed_by', null)
            ->assertJsonPath('data.handovers.0.needs_review', true);
    }

    public function test_deleting_a_cash_movement_recomputes_the_hand_over(): void
    {
        Payment::factory()->create(['amount' => 500, 'method' => 'cash']);
        $this->postJson('/api/v1/treasury/cash-movements', ['type' => 'cash_out', 'amount' => 100, 'notes' => 'Recorded twice'])->assertCreated();
        $movementId = CashMovement::query()->value('id');

        $this->travel(5)->minutes();
        $this->receptionist();
        $this->postJson('/api/v1/treasury/handovers', ['counted_cash' => 500])->assertCreated();

        Sanctum::actingAs($this->owner);
        $this->deleteJson("/api/v1/treasury/cash-movements/{$movementId}")->assertOk();

        $this->assertSame('500.00', CashHandover::query()->value('expected_cash'));
    }

    public function test_a_fix_on_a_reopened_day_moves_the_next_days_hand_over(): void
    {
        $invoice = Invoice::factory()->create(['total_amount' => 2000, 'status' => InvoiceStatus::PARTIAL]);
        $this->travelTo(Carbon::parse('2026-11-05 08:00:00', 'UTC'));
        $wrong = Payment::factory()->create(['invoice_id' => $invoice->id, 'amount' => 1000, 'method' => 'cash']);
        $this->postJson('/api/v1/treasury/days/2026-11-05/close')->assertOk();

        $this->travelTo(Carbon::parse('2026-11-06 08:00:00', 'UTC'));
        Payment::factory()->create(['invoice_id' => $invoice->id, 'amount' => 200, 'method' => 'cash']);
        $this->travel(5)->minutes();
        $this->receptionist();
        $this->postJson('/api/v1/treasury/handovers', ['counted_cash' => 200])->assertCreated();

        Sanctum::actingAs($this->owner);
        $this->assertSame('1200.00', CashHandover::query()->value('expected_cash'));
        $this->deleteJson('/api/v1/treasury/days/2026-11-05/close')->assertOk();
        $this->deleteJson("/api/v1/invoices/{$invoice->id}/payments/{$wrong->id}")->assertOk();

        $this->assertSame('200.00', CashHandover::query()->value('expected_cash'));
    }

    private function receptionist(): User
    {
        $receptionist = User::factory()->receptionist()->create(['tenant_id' => $this->owner->tenant_id]);
        Sanctum::actingAs($receptionist);

        return $receptionist;
    }
}
