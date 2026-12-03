<?php

namespace Tests\Feature\Admin;

use App\Enums\BillingCycle;
use App\Enums\SubscriptionStatus;
use App\Enums\TenantStatus;
use App\Models\Clinic;
use App\Models\Subscription;
use App\Models\Tenant;
use Illuminate\Support\Carbon;
use Tests\TestCase;

class SubscriptionInsightsTest extends TestCase
{
    use PlatformAdminHelpers;

    protected function setUp(): void
    {
        parent::setUp();

        // 12:00 in Cairo on 2026-11-17.
        Carbon::setTestNow(Carbon::parse('2026-11-17 10:00:00', 'UTC'));
    }

    protected function tearDown(): void
    {
        Carbon::setTestNow();

        parent::tearDown();
    }

    /**
     * @param  array<string, mixed>  $attributes
     */
    private function subscription(Tenant $clinic, array $attributes): Subscription
    {
        return Subscription::factory()->create(array_merge([
            'tenant_id' => $clinic->id,
            'plan_type' => 'basic',
            'status' => SubscriptionStatus::ACTIVE,
            'start_date' => '2026-11-01',
            'end_date' => '2027-10-31',
        ], $attributes));
    }

    public function test_relations_inherited_from_tenant_work_on_a_clinic(): void
    {
        $tenant = Tenant::factory()->create();
        $this->subscription($tenant, []);

        $this->assertCount(1, Clinic::query()->findOrFail($tenant->id)->subscriptions);
    }

    public function test_clinic_responses_carry_the_subscription_covering_today(): void
    {
        $this->actingAsPlatformAdmin();
        $clinic = Tenant::factory()->create(['name' => 'Covered']);
        $covering = $this->subscription($clinic, ['plan_type' => 'founder', 'amount' => '500', 'billing_cycle' => BillingCycle::MONTHLY]);
        $future = $this->subscription($clinic, ['start_date' => '2027-11-01', 'end_date' => '2028-10-31']);
        $future->forceFill(['created_at' => now()->addMinute()])->save();
        $empty = Tenant::factory()->create(['name' => 'Empty']);

        $this->getJson('/admin/clinics/'.$clinic->id)
            ->assertOk()
            ->assertJsonPath('data.current_subscription.id', $covering->id)
            ->assertJsonPath('data.current_subscription.plan_type', 'founder')
            ->assertJsonPath('data.current_subscription.user_limit', null)
            ->assertJsonPath('data.current_subscription.end_date', '2027-10-31')
            ->assertJsonPath('data.current_subscription.days_left', 348)
            ->assertJsonPath('data.current_subscription.amount', '500.00')
            ->assertJsonPath('data.current_subscription.billing_cycle', 'monthly');

        $this->getJson('/admin/clinics/'.$empty->id)
            ->assertOk()
            ->assertJsonPath('data.current_subscription', null);

        $items = collect($this->getJson('/admin/clinics')->assertOk()->json('data.items'))->keyBy('id');
        $this->assertSame($covering->id, $items[$clinic->id]['current_subscription']['id']);
        $this->assertNull($items[$empty->id]['current_subscription']);
    }

    public function test_without_a_covering_subscription_the_newest_one_is_current(): void
    {
        $this->actingAsPlatformAdmin();
        $clinic = Tenant::factory()->create();
        $this->subscription($clinic, ['start_date' => '2025-01-01', 'end_date' => '2025-12-31']);
        $newest = $this->subscription($clinic, ['start_date' => '2026-01-01', 'end_date' => '2026-11-10']);
        $newest->forceFill(['created_at' => now()->addMinute()])->save();

        $this->getJson('/admin/clinics/'.$clinic->id)
            ->assertOk()
            ->assertJsonPath('data.current_subscription.id', $newest->id)
            ->assertJsonPath('data.current_subscription.days_left', -7);
    }

    public function test_expire_command_marks_ended_subscriptions_and_leaves_clinics_active(): void
    {
        $clinic = Tenant::factory()->create();
        $ended = $this->subscription($clinic, ['end_date' => '2026-11-16']);
        $endedTrial = $this->subscription($clinic, ['status' => SubscriptionStatus::TRIAL, 'end_date' => '2026-11-10']);
        $endsToday = $this->subscription($clinic, ['end_date' => '2026-11-17']);

        $this->artisan('subscriptions:expire')
            ->expectsOutputToContain('Expired 2 subscription(s).')
            ->assertSuccessful();

        $this->assertSame(SubscriptionStatus::EXPIRED, $ended->fresh()?->status);
        $this->assertSame(SubscriptionStatus::EXPIRED, $endedTrial->fresh()?->status);
        $this->assertSame(SubscriptionStatus::ACTIVE, $endsToday->fresh()?->status);
        $this->assertSame(TenantStatus::ACTIVE, $clinic->fresh()?->status);
    }

    public function test_dashboard_reports_monthly_income_and_subscription_health(): void
    {
        $this->actingAsPlatformAdmin();

        $monthly = Tenant::factory()->create();
        $this->subscription($monthly, ['amount' => '500', 'billing_cycle' => BillingCycle::MONTHLY]);

        $yearly = Tenant::factory()->create();
        $this->subscription($yearly, ['amount' => '6000', 'billing_cycle' => BillingCycle::YEARLY, 'end_date' => '2026-11-20']);

        $noPrice = Tenant::factory()->create();
        $this->subscription($noPrice, []);

        $trial = Tenant::factory()->create();
        $this->subscription($trial, ['status' => SubscriptionStatus::TRIAL, 'amount' => '750', 'billing_cycle' => BillingCycle::MONTHLY]);

        $overdue = Tenant::factory()->create();
        $this->subscription($overdue, ['amount' => '1200', 'billing_cycle' => BillingCycle::MONTHLY, 'start_date' => '2026-10-01', 'end_date' => '2026-11-15']);

        Tenant::factory()->create();

        $suspended = Tenant::factory()->inactive()->create();
        $this->subscription($suspended, ['amount' => '900', 'billing_cycle' => BillingCycle::MONTHLY]);

        $this->getJson('/admin/dashboard')
            ->assertOk()
            ->assertJsonPath('data.subscriptions.mrr', '1000.00')
            ->assertJsonPath('data.subscriptions.currency', 'EGP')
            ->assertJsonPath('data.subscriptions.paying', 2)
            ->assertJsonPath('data.subscriptions.ending_soon', 1)
            ->assertJsonPath('data.subscriptions.overdue', 1)
            ->assertJsonPath('data.subscriptions.without', 1);
    }
}
