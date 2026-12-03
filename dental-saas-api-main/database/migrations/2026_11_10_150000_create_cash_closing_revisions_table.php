<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

/**
 * A closing as it stood before the day was reopened, so its earlier count and review stay visible.
 * New table only: closings reopened before this migration have no saved revision.
 */
return new class extends Migration
{
    public function up(): void
    {
        Schema::create('cash_closing_revisions', function (Blueprint $table) {
            $table->uuid('id')->primary();
            $table->foreignUuid('tenant_id')->constrained('tenants')->cascadeOnDelete();
            $table->date('business_date');
            $table->decimal('opening_cash', 10, 2);
            $table->decimal('expected_cash', 10, 2);
            $table->boolean('auto_closed');
            $table->foreignUuid('closed_by')->nullable()->constrained('users')->nullOnDelete();
            $table->timestamp('closed_at');
            $table->decimal('counted_cash', 10, 2)->nullable();
            $table->string('notes', 1000)->nullable();
            $table->foreignUuid('counted_by')->nullable()->constrained('users')->nullOnDelete();
            $table->timestamp('counted_at')->nullable();
            $table->foreignUuid('reviewed_by')->nullable()->constrained('users')->nullOnDelete();
            $table->timestamp('reviewed_at')->nullable();
            $table->string('review_note', 1000)->nullable();
            $table->foreignUuid('reopened_by')->nullable()->constrained('users')->nullOnDelete();
            $table->timestamp('reopened_at');
            $table->timestamps();

            $table->index(['tenant_id', 'business_date'], 'cash_closing_revisions_tenant_business_date_idx');
            $table->index('closed_by');
            $table->index('counted_by');
            $table->index('reviewed_by');
            $table->index('reopened_by');
        });
    }

    public function down(): void
    {
        Schema::dropIfExists('cash_closing_revisions');
    }
};
