<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

/**
 * One row per closed treasury day. Opening and expected cash are snapshots taken at close.
 * The count is recorded later (once). A reopened day keeps its row with reopened_at set.
 */
return new class extends Migration
{
    public function up(): void
    {
        Schema::create('cash_closings', function (Blueprint $table) {
            $table->uuid('id')->primary();
            $table->foreignUuid('tenant_id')->constrained('tenants')->cascadeOnDelete();
            $table->date('business_date');
            $table->decimal('opening_cash', 12, 2);
            $table->decimal('expected_cash', 12, 2);
            $table->boolean('auto_closed')->default(false);
            $table->foreignUuid('closed_by')->nullable()->constrained('users')->nullOnDelete();
            $table->timestamp('closed_at');
            $table->decimal('counted_cash', 12, 2)->nullable();
            $table->string('notes', 1000)->nullable();
            $table->foreignUuid('counted_by')->nullable()->constrained('users')->nullOnDelete();
            $table->timestamp('counted_at')->nullable();
            $table->timestamp('reopened_at')->nullable();
            $table->timestamps();

            $table->unique(['tenant_id', 'business_date'], 'cash_closings_tenant_business_date_unique');
        });
    }

    public function down(): void
    {
        Schema::dropIfExists('cash_closings');
    }
};
