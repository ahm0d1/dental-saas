<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        Schema::table('clinic_booking_settings', function (Blueprint $table) {
            $table->unsignedTinyInteger('max_bookings_per_phone_per_day')->default(1);
        });

        Schema::table('appointments', function (Blueprint $table) {
            $table->string('portal_locale', 2)->nullable();
        });
    }

    public function down(): void
    {
        Schema::table('appointments', function (Blueprint $table) {
            $table->dropColumn('portal_locale');
        });

        Schema::table('clinic_booking_settings', function (Blueprint $table) {
            $table->dropColumn('max_bookings_per_phone_per_day');
        });
    }
};
