<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Support\Facades\DB;

/**
 * A patient can have at most one waiting entry per clinic. Older duplicates
 * are kept and the newer ones are marked removed before the index is added.
 */
return new class extends Migration
{
    public function up(): void
    {
        DB::statement(<<<'SQL'
            UPDATE waitlist_entries
            SET status = 'removed', updated_at = now()
            WHERE id IN (
                SELECT id FROM (
                    SELECT id, ROW_NUMBER() OVER (
                        PARTITION BY tenant_id, patient_id ORDER BY created_at, id
                    ) AS position
                    FROM waitlist_entries
                    WHERE status = 'waiting'
                ) ranked
                WHERE ranked.position > 1
            )
        SQL);

        DB::statement(<<<'SQL'
            CREATE UNIQUE INDEX waitlist_entries_one_waiting_per_patient
            ON waitlist_entries (tenant_id, patient_id)
            WHERE status = 'waiting'
        SQL);
    }

    public function down(): void
    {
        DB::statement('DROP INDEX IF EXISTS waitlist_entries_one_waiting_per_patient');
    }
};
