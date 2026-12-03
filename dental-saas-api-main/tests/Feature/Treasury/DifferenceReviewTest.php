<?php

namespace Tests\Feature\Treasury;

use App\Enums\UserRole;
use App\Models\CashHandover;
use App\Models\Payment;
use App\Models\User;
use App\Support\Roles\ClinicPermissionGate;
use Illuminate\Support\Carbon;
use Laravel\Sanctum\Sanctum;
use Tests\TestCase;

class DifferenceReviewTest extends TestCase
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

    public function test_owner_reviews_a_count_difference_once(): void
    {
        Payment::factory()->create(['amount' => 400, 'method' => 'cash']);
        $this->postJson('/api/v1/treasury/days/'.self::DAY.'/close', ['counted_cash' => 390, 'notes' => 'Short 10'])->assertOk();

        $this->getJson('/api/v1/treasury/status')->assertJsonPath('data.unreviewed_dates', [self::DAY]);
        $this->getJson('/api/v1/treasury/days/'.self::DAY)
            ->assertJsonPath('data.closing.needs_review', true)
            ->assertJsonPath('data.closing.reviewed_by', null);

        $this->postJson('/api/v1/treasury/days/'.self::DAY.'/review', ['note' => '  Checked with reception  '])
            ->assertOk()
            ->assertJsonPath('data.closing.needs_review', false)
            ->assertJsonPath('data.closing.reviewed_by.id', $this->owner->id)
            ->assertJsonPath('data.closing.review_note', 'Checked with reception');

        $this->getJson('/api/v1/treasury/status')->assertJsonPath('data.unreviewed_dates', []);

        $this->postJson('/api/v1/treasury/days/'.self::DAY.'/review')
            ->assertUnprocessable()
            ->assertJsonValidationErrors(['review']);
    }

    public function test_there_is_nothing_to_review_without_a_difference(): void
    {
        Payment::factory()->create(['amount' => 400, 'method' => 'cash']);

        $this->postJson('/api/v1/treasury/days/'.self::DAY.'/review')
            ->assertUnprocessable()
            ->assertJsonValidationErrors(['review']);

        $this->postJson('/api/v1/treasury/days/'.self::DAY.'/close')->assertOk();
        $this->postJson('/api/v1/treasury/days/'.self::DAY.'/review')
            ->assertUnprocessable()
            ->assertJsonValidationErrors(['review']);

        $this->postJson('/api/v1/treasury/days/'.self::DAY.'/count', ['counted_cash' => 400])->assertOk();
        $this->postJson('/api/v1/treasury/days/'.self::DAY.'/review')
            ->assertUnprocessable()
            ->assertJsonValidationErrors(['review']);
    }

    public function test_reception_cannot_review_or_see_review_state(): void
    {
        Payment::factory()->create(['amount' => 400, 'method' => 'cash']);
        $this->postJson('/api/v1/treasury/days/'.self::DAY.'/close', ['counted_cash' => 390, 'notes' => 'Short 10'])->assertOk();

        Sanctum::actingAs(User::factory()->receptionist()->create(['tenant_id' => $this->owner->tenant_id]));

        $this->getJson('/api/v1/treasury/status')->assertOk()->assertJsonMissingPath('data.unreviewed_dates');
        $this->getJson('/api/v1/treasury/days/'.self::DAY)
            ->assertOk()
            ->assertJsonMissingPath('data.closing.needs_review')
            ->assertJsonMissingPath('data.closing.reviewed_by');
        $this->postJson('/api/v1/treasury/days/'.self::DAY.'/review')->assertForbidden();
    }

    public function test_review_can_be_granted_to_someone_with_history(): void
    {
        Payment::factory()->create(['amount' => 400, 'method' => 'cash']);
        $this->postJson('/api/v1/treasury/days/'.self::DAY.'/close', ['counted_cash' => 390, 'notes' => 'Short 10'])->assertOk();

        $receptionist = User::factory()->receptionist()->create(['tenant_id' => $this->owner->tenant_id]);
        $gate = app(ClinicPermissionGate::class);

        $gate->save($this->owner->tenant_id, 'receptionist', ['treasury:review' => true]);
        Sanctum::actingAs($receptionist);
        $this->postJson('/api/v1/treasury/days/'.self::DAY.'/review')->assertForbidden();

        $gate->save($this->owner->tenant_id, 'receptionist', ['treasury:review' => true, 'treasury:history' => true]);
        $this->postJson('/api/v1/treasury/days/'.self::DAY.'/review')
            ->assertOk()
            ->assertJsonPath('data.closing.reviewed_by.id', $receptionist->id);
    }

    public function test_reopen_clears_the_review(): void
    {
        Payment::factory()->create(['amount' => 400, 'method' => 'cash']);
        $this->postJson('/api/v1/treasury/days/'.self::DAY.'/close', ['counted_cash' => 390, 'notes' => 'Short 10'])->assertOk();
        $this->postJson('/api/v1/treasury/days/'.self::DAY.'/review')->assertOk();

        $this->deleteJson('/api/v1/treasury/days/'.self::DAY.'/close')->assertOk();
        $this->postJson('/api/v1/treasury/days/'.self::DAY.'/close', ['counted_cash' => 380, 'notes' => 'Short 20'])
            ->assertOk()
            ->assertJsonPath('data.closing.needs_review', true)
            ->assertJsonPath('data.closing.reviewed_at', null);

        $this->getJson('/api/v1/treasury/status')->assertJsonPath('data.unreviewed_dates', [self::DAY]);
    }

    public function test_owner_reviews_a_hand_over_difference_once_it_is_final(): void
    {
        Payment::factory()->create(['amount' => 500, 'method' => 'cash']);
        $this->travel(1)->minutes();

        $morning = User::factory()->receptionist()->create(['tenant_id' => $this->owner->tenant_id]);
        $evening = User::factory()->receptionist()->create(['tenant_id' => $this->owner->tenant_id]);

        Sanctum::actingAs($morning);
        $this->postJson('/api/v1/treasury/handovers', ['counted_cash' => 480])->assertCreated();
        $handoverId = CashHandover::query()->value('id');

        Sanctum::actingAs($this->owner);
        $this->getJson('/api/v1/treasury/status')->assertJsonPath('data.unreviewed_dates', []);
        $this->postJson("/api/v1/treasury/handovers/{$handoverId}/review")
            ->assertUnprocessable()
            ->assertJsonValidationErrors(['review']);

        Sanctum::actingAs($evening);
        $this->postJson("/api/v1/treasury/handovers/{$handoverId}/receive", ['counted_cash' => 480])
            ->assertOk()
            ->assertJsonMissingPath('data.needs_review');
        $this->postJson("/api/v1/treasury/handovers/{$handoverId}/review")->assertForbidden();

        Sanctum::actingAs($this->owner);
        $this->getJson('/api/v1/treasury/status')->assertJsonPath('data.unreviewed_dates', [self::DAY]);
        $this->getJson('/api/v1/treasury/days/'.self::DAY)
            ->assertJsonPath('data.handovers.0.handover_difference', '-20.00')
            ->assertJsonPath('data.handovers.0.needs_review', true);

        $this->postJson("/api/v1/treasury/handovers/{$handoverId}/review", ['note' => 'Change given by mistake'])
            ->assertOk()
            ->assertJsonPath('data.needs_review', false)
            ->assertJsonPath('data.reviewed_by.id', $this->owner->id)
            ->assertJsonPath('data.review_note', 'Change given by mistake');

        $this->getJson('/api/v1/treasury/status')->assertJsonPath('data.unreviewed_dates', []);
        $this->postJson("/api/v1/treasury/handovers/{$handoverId}/review")
            ->assertUnprocessable()
            ->assertJsonValidationErrors(['review']);
    }

    public function test_a_pending_hand_over_becomes_reviewable_when_its_day_closes(): void
    {
        Payment::factory()->create(['amount' => 500, 'method' => 'cash']);
        $this->travel(1)->minutes();

        Sanctum::actingAs(User::factory()->receptionist()->create(['tenant_id' => $this->owner->tenant_id]));
        $this->postJson('/api/v1/treasury/handovers', ['counted_cash' => 450])->assertCreated();
        $handoverId = CashHandover::query()->value('id');

        Sanctum::actingAs($this->owner);
        $this->postJson('/api/v1/treasury/days/'.self::DAY.'/close')->assertOk();

        $this->getJson('/api/v1/treasury/status')->assertJsonPath('data.unreviewed_dates', [self::DAY]);
        $this->postJson("/api/v1/treasury/handovers/{$handoverId}/review")->assertOk();
    }
}
