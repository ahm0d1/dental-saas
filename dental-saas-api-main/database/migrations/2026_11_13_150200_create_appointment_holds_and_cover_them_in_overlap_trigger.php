<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        Schema::create('appointment_holds', function (Blueprint $table) {
            $table->uuid('id')->primary();
            $table->foreignUuid('tenant_id')->constrained('tenants')->cascadeOnDelete();
            $table->foreignUuid('doctor_id')->constrained('users')->cascadeOnDelete();
            $table->timestampTz('starts_at');
            $table->timestampTz('ends_at');
            $table->string('kind');
            $table->string('session_token_hash');
            $table->timestampTz('expires_at');
            $table->timestampTz('released_at')->nullable();
            $table->foreignUuid('appointment_id')->nullable()->constrained('appointments')->nullOnDelete();
            $table->timestamps();

            $table->index(['doctor_id', 'released_at']);
        });

        DB::unprepared(<<<'SQL'
            CREATE OR REPLACE FUNCTION prevent_overlapping_doctor_appointments()
            RETURNS trigger AS $$
            BEGIN
                IF NEW.status = 'cancelled' OR NEW.doctor_id IS NULL THEN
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

                IF NEW.status != 'scheduled' THEN
                    RETURN NEW;
                END IF;

                IF EXISTS (
                    SELECT 1 FROM appointments
                    WHERE doctor_id = NEW.doctor_id
                      AND status = 'scheduled'
                      AND id <> NEW.id
                      AND scheduled_at < (NEW.scheduled_at + (NEW.duration_minutes * interval '1 minute'))
                      AND (scheduled_at + (duration_minutes * interval '1 minute')) > NEW.scheduled_at
                ) THEN
                    RAISE EXCEPTION 'This doctor already has an appointment during this time slot.'
                        USING ERRCODE = '23P01';
                END IF;

                RETURN NEW;
            END;
            $$ LANGUAGE plpgsql;
        SQL);
    }

    public function down(): void
    {
        DB::unprepared(<<<'SQL'
            CREATE OR REPLACE FUNCTION prevent_overlapping_doctor_appointments()
            RETURNS trigger AS $$
            BEGIN
                IF NEW.status = 'cancelled' OR NEW.doctor_id IS NULL THEN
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

                IF NEW.status != 'scheduled' THEN
                    RETURN NEW;
                END IF;

                IF EXISTS (
                    SELECT 1 FROM appointments
                    WHERE doctor_id = NEW.doctor_id
                      AND status = 'scheduled'
                      AND id <> NEW.id
                      AND scheduled_at < (NEW.scheduled_at + (NEW.duration_minutes * interval '1 minute'))
                      AND (scheduled_at + (duration_minutes * interval '1 minute')) > NEW.scheduled_at
                ) THEN
                    RAISE EXCEPTION 'This doctor already has an appointment during this time slot.'
                        USING ERRCODE = '23P01';
                END IF;

                RETURN NEW;
            END;
            $$ LANGUAGE plpgsql;
        SQL);

        Schema::dropIfExists('appointment_holds');
    }
};
