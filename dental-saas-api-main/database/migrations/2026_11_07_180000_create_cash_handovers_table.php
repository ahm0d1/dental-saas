<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        Schema::create('cash_handovers', function (Blueprint $table) {
            $table->uuid('id')->primary();
            $table->foreignUuid('tenant_id')->constrained('tenants')->cascadeOnDelete();
            $table->date('business_date');
            $table->foreignUuid('handed_by')->nullable()->constrained('users')->nullOnDelete();
            $table->timestamp('handed_at');
            $table->decimal('expected_cash', 10, 2);
            $table->decimal('handed_cash', 10, 2);
            $table->string('notes', 1000)->nullable();
            $table->foreignUuid('received_by')->nullable()->constrained('users')->nullOnDelete();
            $table->timestamp('received_at')->nullable();
            $table->decimal('received_expected', 10, 2)->nullable();
            $table->decimal('received_cash', 10, 2)->nullable();
            $table->string('received_notes', 1000)->nullable();
            $table->timestamps();

            $table->index(['tenant_id', 'business_date'], 'cash_handovers_tenant_business_date_idx');
        });
    }

    public function down(): void
    {
        Schema::dropIfExists('cash_handovers');
    }
};
