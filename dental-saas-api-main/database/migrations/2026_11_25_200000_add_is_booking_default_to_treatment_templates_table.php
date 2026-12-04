<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        Schema::table('treatment_templates', function (Blueprint $table) {
            $table->boolean('is_booking_default')->default(false)->after('is_active');
        });

        // One booking default per clinic.
        DB::statement('
            CREATE UNIQUE INDEX treatment_templates_one_booking_default_uidx
            ON treatment_templates (tenant_id)
            WHERE is_booking_default = true
        ');
    }

    public function down(): void
    {
        DB::statement('DROP INDEX IF EXISTS treatment_templates_one_booking_default_uidx');

        Schema::table('treatment_templates', function (Blueprint $table) {
            $table->dropColumn('is_booking_default');
        });
    }
};
