<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Support\Facades\DB;

return new class extends Migration
{
    public function up(): void
    {
        $duplicates = DB::select('
            SELECT patient_treatment_id
            FROM invoice_items
            WHERE patient_treatment_id IS NOT NULL
                AND patient_treatment_tooth_id IS NULL
                AND appointment_id IS NULL
                AND deleted_at IS NULL
                AND voided_at IS NULL
            GROUP BY patient_treatment_id
            HAVING COUNT(*) > 1
            ORDER BY patient_treatment_id
        ');

        if ($duplicates !== []) {
            $ids = implode(', ', array_map(
                static fn (object $row): string => (string) $row->patient_treatment_id,
                $duplicates,
            ));

            throw new RuntimeException(
                'Cannot create invoice_items_one_active_treatment_uidx: duplicate active invoice items exist for patient_treatment_id(s): '.$ids.'.'
            );
        }

        DB::statement('
            CREATE UNIQUE INDEX invoice_items_one_active_treatment_uidx
            ON invoice_items (patient_treatment_id)
            WHERE patient_treatment_id IS NOT NULL
                AND patient_treatment_tooth_id IS NULL
                AND appointment_id IS NULL
                AND deleted_at IS NULL
                AND voided_at IS NULL
        ');
    }

    public function down(): void
    {
        DB::statement('DROP INDEX IF EXISTS invoice_items_one_active_treatment_uidx');
    }
};
