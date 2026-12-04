<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Support\Facades\DB;

/**
 * Slot checks read only appointments that end after the new start, instead of a
 * doctor's or patient's whole history. Plain CREATE INDEX (no CONCURRENTLY):
 * it runs inside the migration transaction, and the tables are still small.
 * PostgreSQL 10 compatible, no btree_gist.
 */
return new class extends Migration
{
    public function up(): void
    {
        // AvailabilityService doctor and patient overlap checks (end_at > new start).
        DB::statement('CREATE INDEX IF NOT EXISTS appointments_tenant_doctor_end_at_idx ON appointments (tenant_id, doctor_id, end_at)');
        DB::statement('CREATE INDEX IF NOT EXISTS appointments_tenant_patient_end_at_idx ON appointments (tenant_id, patient_id, end_at)');
        // Its (tenant_id, patient_id) prefix serves every lookup the old index did.
        DB::statement('DROP INDEX IF EXISTS appointments_tenant_id_patient_id_index');

        // The overlap trigger only compares scheduled and pending rows of one doctor.
        DB::statement("CREATE INDEX IF NOT EXISTS appointments_open_doctor_end_at_idx ON appointments (doctor_id, end_at) WHERE status IN ('scheduled', 'pending_confirmation')");

        // The expiry job looks for due portal requests across every clinic.
        DB::statement("CREATE INDEX IF NOT EXISTS appointments_pending_expires_at_idx ON appointments (pending_expires_at) WHERE status = 'pending_confirmation'");

        DB::unprepared($this->overlapFunction(withEndAtBound: true));
    }

    public function down(): void
    {
        DB::unprepared($this->overlapFunction(withEndAtBound: false));

        DB::statement('DROP INDEX IF EXISTS appointments_pending_expires_at_idx');
        DB::statement('DROP INDEX IF EXISTS appointments_open_doctor_end_at_idx');
        DB::statement('CREATE INDEX IF NOT EXISTS appointments_tenant_id_patient_id_index ON appointments (tenant_id, patient_id)');
        DB::statement('DROP INDEX IF EXISTS appointments_tenant_patient_end_at_idx');
        DB::statement('DROP INDEX IF EXISTS appointments_tenant_doctor_end_at_idx');
    }

    /**
     * The function from 2026_11_13_160000 (phase2 booking engine), plus (in up) a bound on the other rows'
     * end_at so the partial index skips finished visits. NEW.end_at is not used:
     * this trigger fires before sync_appointment_end_at sets it.
     */
    private function overlapFunction(bool $withEndAtBound): string
    {
        $endAtBound = $withEndAtBound
            ? "AND end_at > (NEW.scheduled_at AT TIME ZONE 'UTC')"
            : '';

        return <<<SQL
            CREATE OR REPLACE FUNCTION prevent_overlapping_doctor_appointments()
            RETURNS trigger AS \$\$
            BEGIN
                IF NEW.status = 'cancelled' OR NEW.status = 'expired' OR NEW.doctor_id IS NULL THEN
                    RETURN NEW;
                END IF;

                IF TG_OP = 'UPDATE' THEN
                    IF NEW.doctor_id IS NOT DISTINCT FROM OLD.doctor_id
                       AND NEW.scheduled_at IS NOT DISTINCT FROM OLD.scheduled_at
                       AND NEW.duration_minutes IS NOT DISTINCT FROM OLD.duration_minutes
                       AND NEW.status IS NOT DISTINCT FROM OLD.status THEN
                        RETURN NEW;
                    END IF;
                END IF;

                PERFORM pg_advisory_xact_lock(hashtext(NEW.doctor_id::text));

                IF NEW.status <> 'no_show' AND EXISTS (
                    SELECT 1 FROM appointment_holds
                    WHERE doctor_id = NEW.doctor_id
                      AND released_at IS NULL
                      AND expires_at > now()
                      AND starts_at < (
                            (NEW.scheduled_at AT TIME ZONE 'UTC')
                            + (NEW.duration_minutes * interval '1 minute')
                      )
                      AND ends_at > (NEW.scheduled_at AT TIME ZONE 'UTC')
                ) THEN
                    RAISE EXCEPTION 'This time is held by an online booking.'
                        USING ERRCODE = '23P01';
                END IF;

                IF NEW.status NOT IN ('scheduled', 'pending_confirmation') THEN
                    RETURN NEW;
                END IF;

                IF EXISTS (
                    SELECT 1 FROM appointments
                    WHERE doctor_id = NEW.doctor_id
                      AND status IN ('scheduled', 'pending_confirmation')
                      AND id <> NEW.id
                      AND scheduled_at < (NEW.scheduled_at + (NEW.duration_minutes * interval '1 minute'))
                      AND (scheduled_at + (duration_minutes * interval '1 minute')) > NEW.scheduled_at
                      {$endAtBound}
                ) THEN
                    RAISE EXCEPTION 'This doctor already has an appointment during this time slot.'
                        USING ERRCODE = '23P01';
                END IF;

                RETURN NEW;
            END;
            \$\$ LANGUAGE plpgsql;
        SQL;
    }
};
