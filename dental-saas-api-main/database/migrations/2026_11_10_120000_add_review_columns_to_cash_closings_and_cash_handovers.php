<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

/**
 * Owner review of cash differences (day counts and hand-overs). Additive and nullable: existing rows stay unreviewed.
 */
return new class extends Migration
{
    private const TABLES = ['cash_closings', 'cash_handovers'];

    public function up(): void
    {
        foreach (self::TABLES as $name) {
            Schema::table($name, function (Blueprint $table) {
                $table->foreignUuid('reviewed_by')->nullable()->constrained('users')->nullOnDelete();
                $table->timestamp('reviewed_at')->nullable();
                $table->string('review_note', 1000)->nullable();

                $table->index('reviewed_by');
            });
        }
    }

    public function down(): void
    {
        foreach (self::TABLES as $name) {
            Schema::table($name, function (Blueprint $table) {
                $table->dropForeign(['reviewed_by']);
                $table->dropIndex(['reviewed_by']);
                $table->dropColumn(['reviewed_by', 'reviewed_at', 'review_note']);
            });
        }
    }
};
