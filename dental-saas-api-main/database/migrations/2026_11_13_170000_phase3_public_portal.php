<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        Schema::table('appointment_holds', function (Blueprint $table) {
            $table->string('portal_session_hash', 64)->nullable()->index();
        });

        Schema::create('abuse_events', function (Blueprint $table) {
            $table->uuid('id')->primary();
            $table->foreignUuid('tenant_id')->nullable()->constrained('tenants')->nullOnDelete();
            $table->string('ip_hash', 64);
            $table->string('phone_hash', 64)->nullable();
            $table->string('kind');
            $table->jsonb('details')->nullable();
            $table->timestampTz('created_at')->useCurrent();
            $table->index('created_at');
        });
    }

    public function down(): void
    {
        Schema::dropIfExists('abuse_events');

        Schema::table('appointment_holds', function (Blueprint $table) {
            $table->dropIndex(['portal_session_hash']);
            $table->dropColumn('portal_session_hash');
        });
    }
};
