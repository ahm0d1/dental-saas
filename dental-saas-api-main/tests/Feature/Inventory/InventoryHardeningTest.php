<?php

namespace Tests\Feature\Inventory;

use App\Enums\UserRole;
use App\Models\InventoryItem;
use App\Models\InventoryTransaction;
use App\Models\Tenant;
use App\Models\User;
use App\Services\InventoryTransactionService;
use App\Support\Tenancy\CurrentTenant;
use Illuminate\Database\QueryException;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Str;
use Illuminate\Validation\ValidationException;
use Laravel\Sanctum\Sanctum;
use Tests\TestCase;

class InventoryHardeningTest extends TestCase
{
    use RefreshDatabase;

    private Tenant $tenant;

    private User $owner;

    protected function setUp(): void
    {
        parent::setUp();

        $this->tenant = Tenant::factory()->create();
        app(CurrentTenant::class)->set($this->tenant->id);

        $this->owner = User::factory()->create([
            'tenant_id' => $this->tenant->id,
            'role' => UserRole::OWNER,
        ]);
        Sanctum::actingAs($this->owner, ['*']);
    }

    private function item(string $quantity = '0.00', array $attributes = []): InventoryItem
    {
        return InventoryItem::factory()->withQuantity($quantity)->create([
            'tenant_id' => $this->tenant->id,
            ...$attributes,
        ]);
    }

    private function out(InventoryItem $item, string $quantity): void
    {
        app(InventoryTransactionService::class)->create($item, [
            'type' => 'out',
            'quantity' => $quantity,
        ], $this->owner->id);
    }

    // ── Lost update / negative stock ─────────────────────────────

    public function test_out_movement_reads_the_locked_row_not_a_stale_model(): void
    {
        $item = $this->item('5.00');

        // Another request already took the whole stock after this model was loaded.
        DB::table('inventory_items')->where('id', $item->id)->update(['current_quantity' => '0.00']);
        $this->assertSame('5.00', $item->current_quantity);

        try {
            $this->out($item, '1');
            $this->fail('Expected insufficient stock.');
        } catch (ValidationException $e) {
            $this->assertArrayHasKey('quantity', $e->errors());
        }

        $this->assertSame('0.00', $item->fresh()->current_quantity);
        $this->assertSame(0, InventoryTransaction::query()->count());
    }

    public function test_ten_out_movements_on_a_balance_of_five_allow_exactly_five(): void
    {
        $item = $this->item('5.00');
        $accepted = 0;
        $rejected = 0;

        for ($i = 0; $i < 10; $i++) {
            try {
                // The same (stale) model every time, as ten requests loaded it at once.
                $this->out($item, '1');
                $accepted++;
            } catch (ValidationException) {
                $rejected++;
            }
        }

        $this->assertSame(5, $accepted);
        $this->assertSame(5, $rejected);
        $this->assertSame('0.00', $item->fresh()->current_quantity);
        $this->assertSame(5, InventoryTransaction::query()->where('inventory_item_id', $item->id)->count());
    }

    public function test_database_rejects_a_negative_balance_written_around_the_service(): void
    {
        $item = $this->item('1.00');

        $this->expectException(QueryException::class);

        DB::transaction(fn () => DB::table('inventory_items')
            ->where('id', $item->id)
            ->update(['current_quantity' => '-1.00']));
    }

    public function test_database_rejects_a_movement_without_a_positive_quantity(): void
    {
        $item = $this->item('1.00');

        $this->expectException(QueryException::class);

        DB::transaction(fn () => DB::table('inventory_transactions')->insert([
            'id' => (string) Str::uuid(),
            'tenant_id' => $this->tenant->id,
            'inventory_item_id' => $item->id,
            'type' => 'in',
            'quantity' => '0.00',
            'created_at' => now(),
        ]));
    }

    // ── Limits (no 500 on overflow) ──────────────────────────────

    public function test_quantity_and_threshold_above_the_column_limit_are_rejected(): void
    {
        $item = $this->item('1.00');

        $this->postJson("/api/v1/inventory-items/{$item->id}/transactions", [
            'type' => 'in',
            'quantity' => '100000000',
        ])->assertStatus(422)->assertJsonValidationErrors(['quantity']);

        $this->postJson('/api/v1/inventory-items', [
            'name' => 'Gloves',
            'unit' => 'box',
            'cost_price' => 10,
            'minimum_threshold' => '100000000',
        ])->assertStatus(422)->assertJsonValidationErrors(['minimum_threshold']);

        $this->patchJson("/api/v1/inventory-items/{$item->id}", [
            'minimum_threshold' => '100000000',
        ])->assertStatus(422)->assertJsonValidationErrors(['minimum_threshold']);
    }

    public function test_in_movement_that_would_pass_the_balance_limit_is_rejected(): void
    {
        $item = $this->item('99999999.00');

        $this->postJson("/api/v1/inventory-items/{$item->id}/transactions", [
            'type' => 'in',
            'quantity' => '1.00',
        ])->assertStatus(422)->assertJsonValidationErrors(['quantity']);

        $this->assertSame('99999999.00', $item->fresh()->current_quantity);

        $this->postJson("/api/v1/inventory-items/{$item->id}/transactions", [
            'type' => 'in',
            'quantity' => '0.99',
        ])->assertCreated();

        $this->assertSame(InventoryItem::MAX_QUANTITY, $item->fresh()->current_quantity);
    }

    // ── Names ────────────────────────────────────────────────────

    public function test_name_race_that_reaches_the_unique_index_returns_422(): void
    {
        $inserted = false;

        // Simulates a second request inserting the same name after this one passed validation.
        InventoryItem::creating(function (InventoryItem $model) use (&$inserted) {
            if ($inserted) {
                return;
            }
            $inserted = true;

            DB::table('inventory_items')->insert([
                'id' => (string) Str::uuid(),
                'tenant_id' => $this->tenant->id,
                'name' => $model->name,
                'unit' => 'box',
                'created_at' => now(),
                'updated_at' => now(),
            ]);
        });

        $this->postJson('/api/v1/inventory-items', [
            'name' => 'Composite',
            'unit' => 'tube',
            'cost_price' => 5,
        ])->assertStatus(422)
            ->assertJsonPath('errors.name.0', __('inventory.name_taken'));

        // The connection is still usable after the failed insert.
        $this->getJson('/api/v1/inventory-items')->assertOk();
    }

    public function test_rename_race_that_reaches_the_unique_index_returns_422(): void
    {
        $item = $this->item('0.00', ['name' => 'Floss']);
        $inserted = false;

        InventoryItem::updating(function (InventoryItem $model) use (&$inserted) {
            if ($inserted) {
                return;
            }
            $inserted = true;

            DB::table('inventory_items')->insert([
                'id' => (string) Str::uuid(),
                'tenant_id' => $this->tenant->id,
                'name' => $model->name,
                'unit' => 'box',
                'created_at' => now(),
                'updated_at' => now(),
            ]);
        });

        $this->patchJson("/api/v1/inventory-items/{$item->id}", ['name' => 'Floss XL'])
            ->assertStatus(422)
            ->assertJsonPath('errors.name.0', __('inventory.name_taken'));

        $this->assertSame('Floss', $item->fresh()->name);
    }

    public function test_name_of_an_inactive_item_gets_a_reactivate_message(): void
    {
        $this->item('0.00', ['name' => 'Bib', 'is_active' => false]);
        $active = $this->item('0.00', ['name' => 'Mask']);

        $this->postJson('/api/v1/inventory-items', [
            'name' => 'Bib',
            'unit' => 'pack',
            'cost_price' => 2,
        ])->assertStatus(422)
            ->assertJsonPath('errors.name.0', __('inventory.name_taken_inactive'));

        $this->postJson('/api/v1/inventory-items', [
            'name' => 'Mask',
            'unit' => 'pack',
            'cost_price' => 2,
        ])->assertStatus(422)
            ->assertJsonPath('errors.name.0', __('inventory.name_taken'));

        // Renaming another item to the inactive name gets the same hint; keeping its own name is fine.
        $this->patchJson("/api/v1/inventory-items/{$active->id}", ['name' => 'Bib'])
            ->assertStatus(422)
            ->assertJsonPath('errors.name.0', __('inventory.name_taken_inactive'));
        $this->patchJson("/api/v1/inventory-items/{$active->id}", ['name' => 'Mask'])->assertOk();
    }

    public function test_same_name_in_another_clinic_is_allowed(): void
    {
        $other = Tenant::factory()->create();
        InventoryItem::factory()->create(['tenant_id' => $other->id, 'name' => 'Gauze']);
        // The factory's afterMaking keeps tenant context: make sure the row really is in the other clinic.
        DB::table('inventory_items')->where('name', 'Gauze')->update(['tenant_id' => $other->id]);

        $this->postJson('/api/v1/inventory-items', [
            'name' => 'Gauze',
            'unit' => 'pack',
            'cost_price' => 1,
        ])->assertCreated();
    }

    // ── Item id in the body ──────────────────────────────────────

    public function test_body_item_id_must_match_the_route_item_and_is_optional(): void
    {
        $item = $this->item('5.00');
        $other = $this->item('5.00');

        $this->postJson("/api/v1/inventory-items/{$item->id}/transactions", [
            'inventory_item_id' => $other->id,
            'type' => 'out',
            'quantity' => '1',
        ])->assertStatus(422)->assertJsonValidationErrors(['inventory_item_id']);

        $this->assertSame('5.00', $other->fresh()->current_quantity);
        $this->assertSame('5.00', $item->fresh()->current_quantity);

        $this->postJson("/api/v1/inventory-items/{$item->id}/transactions", [
            'type' => 'out',
            'quantity' => '1',
        ])->assertCreated();

        $this->postJson("/api/v1/inventory-items/{$item->id}/transactions", [
            'inventory_item_id' => $item->id,
            'type' => 'out',
            'quantity' => '1',
        ])->assertCreated();

        $this->assertSame('3.00', $item->fresh()->current_quantity);
    }

    // ── Stable ordering on equal created_at ──────────────────────

    public function test_movements_with_the_same_created_at_come_back_in_a_stable_order(): void
    {
        $item = $this->item('0.00');
        $at = now()->startOfSecond();

        $ids = collect(range(1, 4))->map(function () use ($item, $at) {
            $id = (string) Str::uuid();
            DB::table('inventory_transactions')->insert([
                'id' => $id,
                'tenant_id' => $this->tenant->id,
                'inventory_item_id' => $item->id,
                'type' => 'in',
                'quantity' => '1.00',
                'created_at' => $at,
            ]);

            return $id;
        })->sortDesc()->values()->all();

        $first = $this->getJson("/api/v1/inventory-items/{$item->id}/transactions?per_page=2")->assertOk();
        $second = $this->getJson("/api/v1/inventory-items/{$item->id}/transactions?per_page=2&page=2")->assertOk();

        $this->assertSame($ids, [
            ...array_column($first->json('data.items'), 'id'),
            ...array_column($second->json('data.items'), 'id'),
        ]);
    }

    public function test_items_with_the_same_created_at_come_back_in_a_stable_order(): void
    {
        $at = now()->startOfSecond();
        $ids = collect(range(1, 4))
            ->map(fn ($i) => $this->item('0.00', ['name' => "Item {$i}"]))
            ->each(fn (InventoryItem $item) => DB::table('inventory_items')->where('id', $item->id)->update(['created_at' => $at]))
            ->pluck('id')->sortDesc()->values()->all();

        $first = $this->getJson('/api/v1/inventory-items?per_page=2')->assertOk();
        $second = $this->getJson('/api/v1/inventory-items?per_page=2&page=2')->assertOk();

        $this->assertSame($ids, [
            ...array_column($first->json('data.items'), 'id'),
            ...array_column($second->json('data.items'), 'id'),
        ]);
    }
}
