<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Schema;

/**
 * Waitlist entries move from one exact slot to a date range plus an
 * optional time window. Existing rows keep their slot: the day becomes
 * a one-day range and the time becomes a window of the entry's length.
 */
return new class extends Migration
{
    public function up(): void
    {
        Schema::table('waitlist_entries', function (Blueprint $table): void {
            $table->date('date_from')->nullable();
            $table->date('date_to')->nullable();
            $table->time('time_from')->nullable();
            $table->time('time_to')->nullable();
        });

        // A window that would run past midnight becomes "any time".
        DB::statement(<<<'SQL'
            UPDATE waitlist_entries
            SET date_from = preferred_date,
                date_to = preferred_date,
                time_from = CASE
                    WHEN preferred_time + (duration_minutes::int * interval '1 minute') > preferred_time
                    THEN preferred_time END,
                time_to = CASE
                    WHEN preferred_time + (duration_minutes::int * interval '1 minute') > preferred_time
                    THEN preferred_time + (duration_minutes::int * interval '1 minute') END
        SQL);

        DB::statement('ALTER TABLE waitlist_entries ALTER COLUMN date_from SET NOT NULL');

        Schema::table('waitlist_entries', function (Blueprint $table): void {
            $table->dropIndex(['tenant_id', 'preferred_date', 'status']);
            $table->dropColumn(['preferred_date', 'preferred_time']);
            $table->index(['tenant_id', 'status', 'date_from']);
        });
    }

    public function down(): void
    {
        Schema::table('waitlist_entries', function (Blueprint $table): void {
            $table->date('preferred_date')->nullable();
            $table->time('preferred_time')->nullable();
        });

        DB::statement(<<<'SQL'
            UPDATE waitlist_entries
            SET preferred_date = date_from,
                preferred_time = COALESCE(time_from, '09:00')
        SQL);

        DB::statement('ALTER TABLE waitlist_entries ALTER COLUMN preferred_date SET NOT NULL');
        DB::statement('ALTER TABLE waitlist_entries ALTER COLUMN preferred_time SET NOT NULL');

        Schema::table('waitlist_entries', function (Blueprint $table): void {
            $table->dropIndex(['tenant_id', 'status', 'date_from']);
            $table->dropColumn(['date_from', 'date_to', 'time_from', 'time_to']);
            $table->index(['tenant_id', 'preferred_date', 'status']);
        });
    }
};
