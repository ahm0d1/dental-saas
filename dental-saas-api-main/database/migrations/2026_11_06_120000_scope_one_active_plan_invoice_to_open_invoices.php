<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Support\Facades\DB;

/**
 * A fully refunded or cancelled plan invoice is closed. New work on the same plan
 * goes on a new invoice, so closed invoices no longer hold the one-per-plan slot.
 * Schema only: the new predicate is looser than the old one, so existing rows always fit.
 */
return new class extends Migration
{
    public function up(): void
    {
        DB::statement('DROP INDEX IF EXISTS invoices_one_active_plan_uidx');
        DB::statement("
            CREATE UNIQUE INDEX invoices_one_active_plan_uidx
            ON invoices (tenant_id, treatment_plan_id)
            WHERE treatment_plan_id IS NOT NULL
                AND deleted_at IS NULL
                AND status NOT IN ('refunded', 'cancelled')
        ");
    }

    /**
     * Fails if a plan already has a closed invoice next to an open one.
     */
    public function down(): void
    {
        DB::statement('DROP INDEX IF EXISTS invoices_one_active_plan_uidx');
        DB::statement('
            CREATE UNIQUE INDEX invoices_one_active_plan_uidx
            ON invoices (tenant_id, treatment_plan_id)
            WHERE treatment_plan_id IS NOT NULL AND deleted_at IS NULL
        ');
    }
};
