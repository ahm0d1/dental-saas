<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        Schema::create('clinic_booking_settings', function (Blueprint $table) {
            $table->uuid('id')->primary();
            $table->foreignUuid('tenant_id')->unique()->constrained('tenants')->cascadeOnDelete();
            $table->string('slug')->nullable()->unique();
            $table->boolean('online_booking_enabled')->default(false);
            $table->boolean('whatsapp_enabled')->default(false);
            $table->string('public_name')->nullable();
            $table->string('contact_phone')->nullable();
            $table->string('timezone')->default('Africa/Cairo');
            $table->unsignedInteger('min_notice_minutes')->default(60);
            $table->unsignedInteger('max_horizon_days')->default(60);
            $table->unsignedInteger('pending_expiry_working_minutes')->default(30);
            $table->unsignedInteger('reschedule_hold_working_minutes')->default(30);
            $table->unsignedInteger('temp_hold_minutes')->default(5);
            $table->unsignedInteger('self_cancel_cutoff_hours')->default(12);
            $table->unsignedInteger('max_active_upcoming_per_phone')->default(3);
            $table->unsignedInteger('max_pending_per_phone')->default(2);
            $table->boolean('allow_reschedule_any_doctor')->default(false);
            $table->string('opt_in_policy')->default('explicit');
            $table->decimal('low_balance_threshold_egp', 18, 6)->default(50);
            $table->timestamps();
        });

        Schema::create('clinic_booking_slug_history', function (Blueprint $table) {
            $table->uuid('id')->primary();
            $table->foreignUuid('tenant_id')->constrained('tenants')->cascadeOnDelete();
            $table->string('slug')->unique();
            $table->timestampTz('retired_at');
            $table->timestamps();
        });

        Schema::create('clinic_visit_types', function (Blueprint $table) {
            $table->uuid('id')->primary();
            $table->foreignUuid('tenant_id')->constrained('tenants')->cascadeOnDelete();
            $table->string('key');
            $table->unsignedInteger('duration_minutes');
            $table->boolean('enabled_online')->default(false);
            $table->timestamps();

            $table->unique(['tenant_id', 'key']);
        });

        Schema::create('clinic_closures', function (Blueprint $table) {
            $table->uuid('id')->primary();
            $table->foreignUuid('tenant_id')->constrained('tenants')->cascadeOnDelete();
            $table->date('starts_on');
            $table->date('ends_on');
            $table->string('label')->nullable();
            $table->timestamps();
        });

        Schema::create('clinic_breaks', function (Blueprint $table) {
            $table->uuid('id')->primary();
            $table->foreignUuid('tenant_id')->constrained('tenants')->cascadeOnDelete();
            $table->string('weekday');
            $table->string('start_time', 5);
            $table->string('end_time', 5);
            $table->timestamps();
        });
    }

    public function down(): void
    {
        Schema::dropIfExists('clinic_breaks');
        Schema::dropIfExists('clinic_closures');
        Schema::dropIfExists('clinic_visit_types');
        Schema::dropIfExists('clinic_booking_slug_history');
        Schema::dropIfExists('clinic_booking_settings');
    }
};
