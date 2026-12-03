<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Schema;

/**
 * Treasury day on every money row, in clinic local time.
 * Existing payments and refunds are backfilled from created_at (stored in UTC).
 * Expenses already carry expense_date; they gain the payment method (existing rows become cash).
 */
return new class extends Migration
{
    public function up(): void
    {
        $timezone = (string) config('clinic.timezone', 'Africa/Cairo');

        foreach (['payments', 'refunds'] as $table) {
            Schema::table($table, function (Blueprint $blueprint) {
                $blueprint->date('business_date')->nullable()->after('tenant_id');
            });

            DB::statement(
                "UPDATE {$table} SET business_date = ((created_at AT TIME ZONE 'UTC') AT TIME ZONE ?)::date",
                [$timezone],
            );

            DB::statement("ALTER TABLE {$table} ALTER COLUMN business_date SET NOT NULL");

            Schema::table($table, function (Blueprint $blueprint) use ($table) {
                $blueprint->index(['tenant_id', 'business_date'], "{$table}_tenant_business_date_idx");
            });
        }

        Schema::table('expenses', function (Blueprint $table) {
            $table->string('method')->default('cash')->after('amount');
            $table->index(['tenant_id', 'expense_date'], 'expenses_tenant_expense_date_idx');
        });
    }

    public function down(): void
    {
        Schema::table('expenses', function (Blueprint $table) {
            $table->dropIndex('expenses_tenant_expense_date_idx');
            $table->dropColumn('method');
        });

        foreach (['payments', 'refunds'] as $table) {
            Schema::table($table, function (Blueprint $blueprint) use ($table) {
                $blueprint->dropIndex("{$table}_tenant_business_date_idx");
                $blueprint->dropColumn('business_date');
            });
        }
    }
};
