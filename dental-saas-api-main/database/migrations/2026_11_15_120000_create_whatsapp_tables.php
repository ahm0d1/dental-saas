<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        Schema::create('whatsapp_platform_settings', function (Blueprint $table) {
            $table->uuid('id')->primary();
            $table->boolean('enabled')->default(false);
            $table->boolean('confirmation_enabled')->default(false);
            $table->boolean('reminder_enabled')->default(false);
            $table->text('confirmation_template');
            $table->text('reminder_template');
            $table->timestamps();
        });

        Schema::create('whatsapp_accounts', function (Blueprint $table) {
            $table->uuid('id')->primary();
            $table->foreignUuid('tenant_id')->unique()->constrained('tenants')->cascadeOnDelete();
            $table->string('session_name')->unique();
            $table->string('phone_e164')->nullable();
            $table->string('status')->default('unknown');
            $table->boolean('enabled')->default(false);
            $table->boolean('confirmation_enabled')->default(true);
            $table->boolean('reminder_enabled')->default(true);
            $table->unsignedInteger('monthly_limit')->nullable();
            $table->timestamp('last_status_at')->nullable();
            $table->string('last_error', 500)->nullable();
            $table->timestamps();
        });

        Schema::create('whatsapp_messages', function (Blueprint $table) {
            $table->uuid('id')->primary();
            $table->foreignUuid('tenant_id')->constrained('tenants')->cascadeOnDelete();
            $table->foreignUuid('appointment_id')->nullable()->constrained('appointments')->nullOnDelete();
            $table->string('type');
            $table->string('idempotency_key')->unique();
            $table->string('phone_e164')->nullable();
            $table->string('chat_id')->nullable();
            $table->string('session_name')->nullable();
            $table->text('body');
            $table->timestamp('scheduled_at')->nullable();
            $table->timestamp('sent_at')->nullable();
            $table->string('waha_message_id')->nullable()->index();
            $table->string('status');
            $table->string('skip_reason')->nullable();
            $table->string('error', 500)->nullable();
            $table->unsignedSmallInteger('attempts')->default(0);
            $table->timestamps();

            $table->index(['status', 'scheduled_at']);
            $table->index(['tenant_id', 'created_at']);
            $table->index(['appointment_id', 'type']);
        });
    }

    public function down(): void
    {
        Schema::dropIfExists('whatsapp_messages');
        Schema::dropIfExists('whatsapp_accounts');
        Schema::dropIfExists('whatsapp_platform_settings');
    }
};
