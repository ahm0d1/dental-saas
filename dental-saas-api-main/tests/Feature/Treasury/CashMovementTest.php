<?php

namespace Tests\Feature\Treasury;

use App\Enums\UserRole;
use App\Models\CashClosing;
use App\Models\CashMovement;
use App\Models\Tenant;
use App\Models\User;
use App\Support\Roles\ClinicPermissionGate;
use Illuminate\Support\Carbon;
use Laravel\Sanctum\Sanctum;
use Tests\TestCase;

class CashMovementTest extends TestCase
{
    private const URL = '/api/v1/treasury/cash-movements';

    protected function setUp(): void
    {
        parent::setUp();

        // 10:00 in Cairo on Nov 6.
        $this->travelTo(Carbon::parse('2026-11-06 08:00:00', 'UTC'));
    }

    public function test_reception_records_movements_on_the_current_day(): void
    {
        $receptionist = $this->actingAsTenantUser(role: UserRole::RECEPTIONIST);

        $this->postJson(self::URL, ['type' => 'cash_in', 'amount' => 200, 'notes' => 'Change for the drawer'])
            ->assertCreated()
            ->assertJsonPath('data.business_date', '2026-11-06')
            ->assertJsonPath('data.direction', 'in');

        $owner = User::factory()->owner()->create(['tenant_id' => $receptionist->tenant_id]);
        Sanctum::actingAs($owner);

        $this->postJson(self::URL, ['type' => 'owner_withdrawal', 'amount' => '1000.00'])
            ->assertCreated()
            ->assertJsonPath('data.type', 'owner_withdrawal')
            ->assertJsonPath('data.direction', 'out')
            ->assertJsonPath('data.amount', '1000.00');

        Sanctum::actingAs($receptionist);

        $this->getJson(self::URL)
            ->assertOk()
            ->assertJsonCount(2, 'data')
            ->assertJsonPath('data.0.notes', 'Change for the drawer')
            ->assertJsonPath('data.1.type', 'owner_withdrawal');
    }

    public function test_cash_out_needs_the_withdraw_permission(): void
    {
        $receptionist = $this->actingAsTenantUser(role: UserRole::RECEPTIONIST);

        foreach (['owner_withdrawal', 'bank_deposit'] as $type) {
            $this->postJson(self::URL, ['type' => $type, 'amount' => 100])->assertForbidden();
        }
        $this->postJson(self::URL, ['type' => 'cash_out', 'amount' => 100, 'notes' => 'Courier'])->assertForbidden();
        $this->assertSame(0, CashMovement::query()->count());

        app(ClinicPermissionGate::class)->save($receptionist->tenant_id, 'receptionist', ['cashMovement:withdraw' => true]);

        $this->postJson(self::URL, ['type' => 'bank_deposit', 'amount' => 100])->assertCreated();
    }

    public function test_input_is_validated(): void
    {
        $this->actingAsTenantUser(role: UserRole::OWNER);

        $this->postJson(self::URL, ['type' => 'cash_out', 'amount' => 50])
            ->assertUnprocessable()
            ->assertJsonValidationErrors(['notes']);

        $this->postJson(self::URL, ['type' => 'cash_in', 'amount' => 50, 'notes' => '   '])
            ->assertUnprocessable()
            ->assertJsonValidationErrors(['notes']);

        foreach ([0, '-5', '10.005', '1e3', '100000000'] as $amount) {
            $this->postJson(self::URL, ['type' => 'bank_deposit', 'amount' => $amount])
                ->assertUnprocessable()
                ->assertJsonValidationErrors(['amount']);
        }

        $this->postJson(self::URL, ['type' => 'gift', 'amount' => 10])
            ->assertUnprocessable()
            ->assertJsonValidationErrors(['type']);

        $this->postJson(self::URL, ['type' => ['x'], 'amount' => 10])
            ->assertUnprocessable()
            ->assertJsonValidationErrors(['type']);

        $this->getJson(self::URL.'?date=06-11-2026')
            ->assertUnprocessable()
            ->assertJsonValidationErrors(['date']);

        $this->assertSame(0, CashMovement::query()->count());
    }

    public function test_business_date_cannot_be_sent_by_the_client(): void
    {
        $this->actingAsTenantUser(role: UserRole::OWNER);

        $this->postJson(self::URL, ['type' => 'bank_deposit', 'amount' => 300, 'business_date' => '2020-01-01'])
            ->assertCreated()
            ->assertJsonPath('data.business_date', '2026-11-06');
    }

    public function test_doctor_cannot_use_the_treasury(): void
    {
        $this->actingAsTenantUser(role: UserRole::DOCTOR);

        $this->postJson(self::URL, ['type' => 'bank_deposit', 'amount' => 10])->assertForbidden();
        $this->getJson(self::URL)->assertForbidden();
    }

    public function test_reception_sees_only_the_current_day_and_the_owner_sees_any_day(): void
    {
        $owner = $this->actingAsTenantUser(role: UserRole::OWNER);
        $past = CashMovement::factory()->create(['business_date' => '2026-11-01', 'created_by' => $owner->id]);

        $this->getJson(self::URL.'?date=2026-11-01')
            ->assertOk()
            ->assertJsonPath('data.0.id', $past->id);

        $receptionist = User::factory()->receptionist()->create(['tenant_id' => $owner->tenant_id]);
        Sanctum::actingAs($receptionist);

        $this->getJson(self::URL.'?date=2026-11-01')->assertForbidden();
        $this->getJson(self::URL.'?date=2026-11-06')->assertOk();
    }

    public function test_reception_reads_movements_of_a_day_waiting_for_its_count(): void
    {
        $owner = $this->actingAsTenantUser(role: UserRole::OWNER);
        CashMovement::factory()->create(['business_date' => '2026-11-05', 'created_by' => $owner->id]);
        $closing = CashClosing::factory()->create(['business_date' => '2026-11-05', 'expected_cash' => 0]);

        $receptionist = User::factory()->receptionist()->create(['tenant_id' => $owner->tenant_id]);
        Sanctum::actingAs($receptionist);

        $this->getJson(self::URL.'?date=2026-11-05')->assertOk()->assertJsonCount(1, 'data');
        $this->getJson(self::URL.'?date=2026-11-01')->assertForbidden();

        $closing->update(['counted_cash' => 0, 'counted_by' => $owner->id, 'counted_at' => now()]);

        $this->getJson(self::URL.'?date=2026-11-05')->assertForbidden();

        Sanctum::actingAs($owner);
        $this->getJson(self::URL.'?date=2026-11-05')->assertOk();
    }

    public function test_only_the_owner_deletes_a_movement(): void
    {
        $owner = $this->actingAsTenantUser(role: UserRole::OWNER);
        $movement = CashMovement::factory()->create(['created_by' => $owner->id]);

        $receptionist = User::factory()->receptionist()->create(['tenant_id' => $owner->tenant_id]);
        Sanctum::actingAs($receptionist);
        $this->deleteJson(self::URL."/{$movement->id}")->assertForbidden();

        Sanctum::actingAs($owner);
        $this->deleteJson(self::URL."/{$movement->id}")->assertOk();

        $this->assertSoftDeleted('cash_movements', ['id' => $movement->id]);
    }

    public function test_movements_of_another_clinic_are_not_visible(): void
    {
        $other = Tenant::factory()->create();
        $this->actingAsTenantUser(tenant: $other, role: UserRole::OWNER);
        $foreign = CashMovement::factory()->create();

        $this->actingAsTenantUser(role: UserRole::OWNER);

        $this->getJson(self::URL)->assertOk()->assertJsonCount(0, 'data');
        $this->deleteJson(self::URL."/{$foreign->id}")->assertNotFound();
        $this->assertNotSoftDeleted('cash_movements', ['id' => $foreign->id]);
    }
}
