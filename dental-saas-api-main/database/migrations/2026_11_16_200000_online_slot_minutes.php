<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        Schema::table('clinic_booking_settings', function (Blueprint $table) {
            $table->unsignedSmallInteger('online_slot_minutes')->default(30);
        });

        DB::statement('ALTER TABLE appointments ALTER COLUMN appointment_type DROP NOT NULL');
    }

    public function down(): void
    {
        DB::statement("UPDATE appointments SET appointment_type = 'consultation' WHERE appointment_type IS NULL");
        DB::statement('ALTER TABLE appointments ALTER COLUMN appointment_type SET NOT NULL');

        Schema::table('clinic_booking_settings', function (Blueprint $table) {
            $table->dropColumn('online_slot_minutes');
        });
    }
};
