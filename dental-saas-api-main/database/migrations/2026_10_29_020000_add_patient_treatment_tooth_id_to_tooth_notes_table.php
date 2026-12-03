<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        // Existing rows are local test data only. This branch is not merged to main,
        // so they are deleted rather than backfilled onto a treatment tooth.
        DB::table('tooth_notes')->delete();

        Schema::table('tooth_notes', function (Blueprint $table) {
            $table->foreignUuid('patient_treatment_tooth_id')
                ->after('patient_id')
                ->constrained('patient_treatment_teeth')
                ->cascadeOnDelete();
        });
    }

    public function down(): void
    {
        Schema::table('tooth_notes', function (Blueprint $table) {
            $table->dropConstrainedForeignId('patient_treatment_tooth_id');
        });
    }
};
