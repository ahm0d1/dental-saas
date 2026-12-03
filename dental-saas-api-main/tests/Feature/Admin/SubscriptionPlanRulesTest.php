<?php

namespace Tests\Feature\Admin;

use App\Enums\BillingCycle;
use App\Models\Subscription;
use App\Models\Tenant;
use Tests\TestCase;

class SubscriptionPlanRulesTest extends TestCase
{
    use PlatformAdminHelpers;

    /**
     * @param  array<string, mixed>  $overrides
     * @return array<string, mixed>
     */
    private function payload(Tenant $clinic, array $overrides = []): array
    {
        return array_merge([
            'tenant_id' => $clinic->id,
            'plan_type' => 'basic',
            'status' => 'active',
            'start_date' => '2026-11-01',
            'end_date' => '2027-10-31',
        ], $overrides);
    }

    public function test_only_the_plans_sold_today_are_accepted_on_create(): void
    {
        $this->actingAsPlatformAdmin();
        $clinic = Tenant::factory()->create();

        $this->postJson('/admin/subscriptions', $this->payload($clinic, ['plan_type' => 'Premium']))
            ->assertUnprocessable()
            ->assertJsonValidationErrors('plan_type');

        $this->postJson('/admin/subscriptions', $this->payload($clinic, ['plan_type' => 'founder']))
            ->assertCreated()
            ->assertJsonPath('data.plan_type', 'founder')
            ->assertJsonPath('data.user_limit', null);

        $this->postJson('/admin/subscriptions', $this->payload($clinic, ['plan_type' => 'basic']))
            ->assertCreated()
            ->assertJsonPath('data.user_limit', 6);
    }

    public function test_amount_and_billing_cycle_go_together(): void
    {
        $this->actingAsPlatformAdmin();
        $clinic = Tenant::factory()->create();

        $this->postJson('/admin/subscriptions', $this->payload($clinic, ['amount' => '500']))
            ->assertUnprocessable()
            ->assertJsonValidationErrors('billing_cycle');

        $this->postJson('/admin/subscriptions', $this->payload($clinic, ['billing_cycle' => 'yearly']))
            ->assertUnprocessable()
            ->assertJsonValidationErrors('amount');

        $this->postJson('/admin/subscriptions', $this->payload($clinic, ['amount' => '500.505', 'billing_cycle' => 'monthly']))
            ->assertUnprocessable()
            ->assertJsonValidationErrors('amount');

        $this->postJson('/admin/subscriptions', $this->payload($clinic, ['amount' => '5000.50', 'billing_cycle' => 'yearly']))
            ->assertCreated()
            ->assertJsonPath('data.amount', '5000.50')
            ->assertJsonPath('data.billing_cycle', 'yearly');
    }

    public function test_end_date_alone_is_checked_against_the_stored_start_date(): void
    {
        $this->actingAsPlatformAdmin();
        $subscription = Subscription::factory()->create([
            'start_date' => '2026-11-01',
            'end_date' => '2026-11-30',
        ]);

        $this->putJson('/admin/subscriptions/'.$subscription->id, ['end_date' => '2027-10-31'])
            ->assertOk()
            ->assertJsonPath('data.end_date', fn (string $value) => str_starts_with($value, '2027-10-31'));

        $this->putJson('/admin/subscriptions/'.$subscription->id, ['end_date' => '2026-10-01'])
            ->assertUnprocessable()
            ->assertJsonValidationErrors('end_date');

        $this->putJson('/admin/subscriptions/'.$subscription->id, ['start_date' => '2028-01-01'])
            ->assertUnprocessable()
            ->assertJsonValidationErrors('end_date');
    }

    public function test_a_subscription_cannot_move_to_another_clinic(): void
    {
        $this->actingAsPlatformAdmin();
        $subscription = Subscription::factory()->create();
        $other = Tenant::factory()->create();

        $this->putJson('/admin/subscriptions/'.$subscription->id, ['tenant_id' => $other->id])
            ->assertUnprocessable()
            ->assertJsonValidationErrors('tenant_id');

        $this->assertNotSame($other->id, $subscription->fresh()?->tenant_id);
    }

    public function test_an_older_free_text_plan_passes_unchanged_but_cannot_be_set_again(): void
    {
        $this->actingAsPlatformAdmin();
        $subscription = Subscription::factory()->create(['plan_type' => 'Premium']);

        $this->putJson('/admin/subscriptions/'.$subscription->id, ['plan_type' => 'Premium', 'notes' => 'Kept'])
            ->assertOk()
            ->assertJsonPath('data.plan_type', 'Premium')
            ->assertJsonPath('data.user_limit', null);

        $this->putJson('/admin/subscriptions/'.$subscription->id, ['plan_type' => 'Gold'])
            ->assertUnprocessable()
            ->assertJsonValidationErrors('plan_type');

        $this->putJson('/admin/subscriptions/'.$subscription->id, ['plan_type' => 'advanced'])
            ->assertOk()
            ->assertJsonPath('data.user_limit', 15);
    }

    public function test_amount_on_update_needs_a_billing_cycle_stored_or_sent(): void
    {
        $this->actingAsPlatformAdmin();
        $subscription = Subscription::factory()->create();

        $this->putJson('/admin/subscriptions/'.$subscription->id, ['amount' => '750'])
            ->assertUnprocessable()
            ->assertJsonValidationErrors('billing_cycle');

        $this->putJson('/admin/subscriptions/'.$subscription->id, ['amount' => '750', 'billing_cycle' => 'monthly'])
            ->assertOk()
            ->assertJsonPath('data.amount', '750.00');

        $this->assertSame(BillingCycle::MONTHLY, $subscription->fresh()?->billing_cycle);

        $this->putJson('/admin/subscriptions/'.$subscription->id, ['amount' => '800'])
            ->assertOk()
            ->assertJsonPath('data.amount', '800.00');
    }

    public function test_mark_paid_needs_a_uuid(): void
    {
        $this->actingAsPlatformAdmin();

        $this->patchJson('/admin/subscriptions/not-a-uuid/mark-paid')->assertNotFound();
    }
}
