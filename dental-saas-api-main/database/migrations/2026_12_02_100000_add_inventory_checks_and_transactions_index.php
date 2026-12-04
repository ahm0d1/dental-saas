<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Support\Facades\DB;

/**
 * Last line of defence behind InventoryTransactionService: the stock balance never goes
 * below zero and a movement always has a positive quantity.
 * NOT VALID: checked on every new write, existing rows are not scanned, so this cannot
 * fail on production data. PostgreSQL 10 compatible.
 *
 * The movements list filters by item and sorts by created_at; the new index serves both
 * and its (tenant_id, inventory_item_id) prefix covers the old index. The single-column
 * inventory_item_id index stays for the foreign key cascade.
 */
return new class extends Migration
{
    public function up(): void
    {
        DB::statement('ALTER TABLE inventory_items ADD CONSTRAINT inventory_items_current_quantity_non_negative CHECK (current_quantity >= 0) NOT VALID');
        DB::statement('ALTER TABLE inventory_transactions ADD CONSTRAINT inventory_transactions_quantity_positive CHECK (quantity > 0) NOT VALID');

        DB::statement('CREATE INDEX IF NOT EXISTS inventory_transactions_tenant_item_created_at_idx ON inventory_transactions (tenant_id, inventory_item_id, created_at)');
        DB::statement('DROP INDEX IF EXISTS inventory_transactions_tenant_id_inventory_item_id_index');
    }

    public function down(): void
    {
        DB::statement('CREATE INDEX IF NOT EXISTS inventory_transactions_tenant_id_inventory_item_id_index ON inventory_transactions (tenant_id, inventory_item_id)');
        DB::statement('DROP INDEX IF EXISTS inventory_transactions_tenant_item_created_at_idx');

        DB::statement('ALTER TABLE inventory_transactions DROP CONSTRAINT IF EXISTS inventory_transactions_quantity_positive');
        DB::statement('ALTER TABLE inventory_items DROP CONSTRAINT IF EXISTS inventory_items_current_quantity_non_negative');
    }
};
