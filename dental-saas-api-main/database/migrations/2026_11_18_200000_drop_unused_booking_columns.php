<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

/**
 * Columns added with the booking portal that nothing reads: WhatsApp consent is
 * decided by WhatsappConsent, reminders by whatsapp_messages, and there is no
 * message balance.
 */
return new class extends Migration
{
    public function up(): void
    {
        Schema::table('clinic_booking_settings', function (Blueprint $table) {
            $table->dropColumn(['opt_in_policy', 'low_balance_threshold_egp']);
        });

        Schema::table('appointments', function (Blueprint $table) {
            $table->dropColumn('reminder_state');
        });
    }

    public function down(): void
    {
        Schema::table('clinic_booking_settings', function (Blueprint $table) {
            $table->string('opt_in_policy')->default('explicit');
            $table->decimal('low_balance_threshold_egp', 18, 6)->default(50);
        });

        Schema::table('appointments', function (Blueprint $table) {
            $table->string('reminder_state')->default('none');
        });
    }
};
