<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Schema;

/**
 * Cash the person who counted the day was answerable for: from the last hand-over (or the opening)
 * to the close. Additive and nullable; existing counts get the day's expected cash
 * (hand-overs are not deployed yet, so the two are the same in production).
 */
return new class extends Migration
{
    public function up(): void
    {
        Schema::table('cash_closings', function (Blueprint $table) {
            $table->decimal('count_expected_cash', 12, 2)->nullable()->after('counted_cash');
        });

        DB::table('cash_closings')
            ->whereNotNull('counted_cash')
            ->update(['count_expected_cash' => DB::raw('expected_cash')]);
    }

    public function down(): void
    {
        Schema::table('cash_closings', function (Blueprint $table) {
            $table->dropColumn('count_expected_cash');
        });
    }
};
