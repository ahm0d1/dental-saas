<?php

namespace Tests\Feature\Treasury;

use App\Enums\UserRole;
use App\Models\CashClosing;
use App\Models\CashHandover;
use App\Models\Payment;
use App\Models\User;
use App\Support\Tenancy\CurrentTenant;
use Illuminate\Support\Carbon;
use Laravel\Sanctum\Sanctum;
use Tests\TestCase;

/**
 * A count recorded late moves what later days started from, and a hand-over difference
 * is not charged again to the person who counted at close.
 */
class CountCorrectnessTest extends TestCase
{
    private User $owner;

    protected function setUp(): void
    {
        parent::setUp();

        $this->owner = $this->actingAsTenantUser(role: UserRole::OWNER);
    }

    public function test_a_late_count_moves_later_closings_up_to_the_next_counted_day(): void
    {
        $this->dayWithCash('2026-11-05', 1000);
        $this->dayWithCash('2026-11-06', 500);

        // The drawer was short 100 since Nov 5, so Nov 6 counts short too, and the owner reviews it.
        $this->postJson('/api/v1/treasury/days/2026-11-06/count', ['counted_cash' => '1400.00', 'notes' => 'Short 100'])
            ->assertOk()
            ->assertJsonPath('data.closing.difference', '-100.00');
        $this->postJson('/api/v1/treasury/days/2026-11-06/review')->assertOk();

        $this->dayWithCash('2026-11-07', 200);

        $this->postJson('/api/v1/treasury/days/2026-11-05/count', ['counted_cash' => '900.00', 'notes' => 'Short 100'])
            ->assertOk()
            ->assertJsonPath('data.closing.difference', '-100.00');

        $this->getJson('/api/v1/treasury/days/2026-11-06')
            ->assertJsonPath('data.opening_cash', '900.00')
            ->assertJsonPath('data.closing.expected_cash', '1400.00')
            ->assertJsonPath('data.closing.difference', '0.00')
            ->assertJsonPath('data.closing.needs_review', false)
            ->assertJsonPath('data.closing.reviewed_by', null);

        // Nov 6 was counted, so Nov 7 already started from that count.
        $this->getJson('/api/v1/treasury/days/2026-11-07')
            ->assertJsonPath('data.opening_cash', '1400.00')
            ->assertJsonPath('data.closing.expected_cash', '1600.00');

        $this->getJson('/api/v1/treasury/status')->assertJsonPath('data.unreviewed_dates', ['2026-11-05']);

        $this->getJson('/api/v1/treasury/days?from=2026-11-05&to=2026-11-07')
            ->assertJsonPath('data.days.1.difference', '0.00')
            ->assertJsonPath('data.totals.difference', '-100.00');
    }

    public function test_a_late_count_moves_the_first_hand_over_of_the_next_day(): void
    {
        $this->dayWithCash('2026-11-05', 1000);

        $this->travelTo(Carbon::parse('2026-11-06 08:00:00', 'UTC'));
        Payment::factory()->create(['amount' => 200, 'method' => 'cash']);
        $this->asReceptionist();
        $this->postJson('/api/v1/treasury/handovers', ['counted_cash' => '1100.00'])->assertCreated();

        Sanctum::actingAs($this->owner);
        $this->getJson('/api/v1/treasury/days/2026-11-06')->assertJsonPath('data.handovers.0.handover_difference', '-100.00');

        $this->postJson('/api/v1/treasury/days/2026-11-05/count', ['counted_cash' => '900.00', 'notes' => 'Short 100'])->assertOk();

        $this->getJson('/api/v1/treasury/days/2026-11-06')
            ->assertJsonPath('data.opening_cash', '900.00')
            ->assertJsonPath('data.handovers.0.expected_cash', '1100.00')
            ->assertJsonPath('data.handovers.0.handover_difference', '0.00');
    }

    public function test_reopening_a_counted_day_moves_the_hand_over_back_until_it_is_counted_again(): void
    {
        $this->travelTo(Carbon::parse('2026-11-05 08:00:00', 'UTC'));
        Payment::factory()->create(['amount' => 1000, 'method' => 'cash']);
        $this->postJson('/api/v1/treasury/days/2026-11-05/close', ['counted_cash' => '900.00', 'notes' => 'Short 100'])->assertOk();

        $this->travelTo(Carbon::parse('2026-11-06 08:00:00', 'UTC'));
        Payment::factory()->create(['amount' => 200, 'method' => 'cash']);
        $this->asReceptionist();
        $this->postJson('/api/v1/treasury/handovers', ['counted_cash' => '1100.00'])->assertCreated();
        Sanctum::actingAs($this->owner);

        $this->deleteJson('/api/v1/treasury/days/2026-11-05/close')->assertOk();
        $this->assertSame('1200.00', CashHandover::query()->value('expected_cash'));

        $this->postJson('/api/v1/treasury/days/2026-11-05/close', ['counted_cash' => '900.00', 'notes' => 'Short 100'])->assertOk();
        $this->assertSame('1100.00', CashHandover::query()->value('expected_cash'));
    }

    public function test_a_hand_over_shortage_is_not_charged_again_to_whoever_counts_at_close(): void
    {
        $this->travelTo(Carbon::parse('2026-11-06 08:00:00', 'UTC'));
        Payment::factory()->create(['amount' => 500, 'method' => 'cash']);

        $this->asReceptionist();
        $this->postJson('/api/v1/treasury/handovers', ['counted_cash' => '400.00'])->assertCreated();

        $this->travel(10)->minutes();
        $evening = $this->asReceptionist();
        $handoverId = CashHandover::query()->value('id');
        $this->postJson("/api/v1/treasury/handovers/{$handoverId}/receive", ['counted_cash' => '400.00'])->assertOk();

        $this->travel(5)->minutes();
        Payment::factory()->create(['amount' => 300, 'method' => 'cash']);

        // 20:40 in Cairo: inside the reception close window.
        $this->travelTo(Carbon::parse('2026-11-06 18:40:00', 'UTC'));
        $this->postJson('/api/v1/treasury/days/2026-11-06/close', ['counted_cash' => '700.00'])
            ->assertOk()
            ->assertJsonMissingPath('data.closing.count_expected_cash')
            ->assertJsonMissingPath('data.closing.count_difference');

        Sanctum::actingAs($this->owner);
        $this->getJson('/api/v1/treasury/days/2026-11-06')
            ->assertJsonPath('data.closing.difference', '-100.00')
            ->assertJsonPath('data.closing.count_expected_cash', '700.00')
            ->assertJsonPath('data.closing.count_difference', '0.00')
            ->assertJsonPath('data.closing.counted_by.id', $evening->id)
            ->assertJsonPath('data.closing.needs_review', false)
            ->assertJsonPath('data.handovers.0.needs_review', true);

        $this->getJson('/api/v1/treasury/days?from=2026-11-06&to=2026-11-06')
            ->assertJsonPath('data.days.0.difference', '-100.00')
            ->assertJsonPath('data.days.0.count_difference', '0.00');

        $this->getJson('/api/v1/treasury/status')->assertJsonPath('data.unreviewed_dates', ['2026-11-06']);

        $this->postJson('/api/v1/treasury/days/2026-11-06/review')
            ->assertUnprocessable()
            ->assertJsonValidationErrors(['review']);
        $this->postJson("/api/v1/treasury/handovers/{$handoverId}/review")->assertOk();

        $this->getJson('/api/v1/treasury/status')->assertJsonPath('data.unreviewed_dates', []);
    }

    public function test_the_counter_still_answers_for_a_shortage_after_the_hand_over(): void
    {
        $this->travelTo(Carbon::parse('2026-11-06 08:00:00', 'UTC'));
        Payment::factory()->create(['amount' => 500, 'method' => 'cash']);

        $this->asReceptionist();
        $this->postJson('/api/v1/treasury/handovers', ['counted_cash' => '500.00'])->assertCreated();

        Sanctum::actingAs($this->owner);
        $this->travel(5)->minutes();
        Payment::factory()->create(['amount' => 300, 'method' => 'cash']);
        $this->postJson('/api/v1/treasury/days/2026-11-06/close', ['counted_cash' => '750.00', 'notes' => 'Short 50'])->assertOk();

        // Nobody received the drawer: the counter answers from the handed count.
        $this->getJson('/api/v1/treasury/days/2026-11-06')
            ->assertJsonPath('data.closing.count_expected_cash', '800.00')
            ->assertJsonPath('data.closing.count_difference', '-50.00')
            ->assertJsonPath('data.closing.needs_review', true);
    }

    /**
     * A day with one cash payment at 10:00 Cairo, closed automatically after hours without a count.
     */
    private function dayWithCash(string $date, int $amount): void
    {
        $this->travelTo(Carbon::parse("{$date} 08:00:00", 'UTC'));
        Payment::factory()->create(['amount' => $amount, 'method' => 'cash']);

        $this->travelTo(Carbon::parse("{$date} 20:00:00", 'UTC'));
        $this->artisan('treasury:auto-close')->assertSuccessful()->run();
        app(CurrentTenant::class)->set($this->owner->tenant_id);

        $this->assertTrue(CashClosing::query()->where('business_date', $date)->exists());
    }

    private function asReceptionist(): User
    {
        $receptionist = User::factory()->receptionist()->create(['tenant_id' => $this->owner->tenant_id]);
        Sanctum::actingAs($receptionist);

        return $receptionist;
    }
}
