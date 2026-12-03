<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Schema;
use Illuminate\Support\Str;

return new class extends Migration
{
    public function up(): void
    {
        Schema::table('patients', function (Blueprint $table) {
            $table->dropUnique(['tenant_id', 'phone']);
        });

        Schema::create('reschedule_requests', function (Blueprint $table) {
            $table->uuid('id')->primary();
            $table->foreignUuid('tenant_id')->constrained('tenants')->cascadeOnDelete();
            $table->foreignUuid('appointment_id')->constrained('appointments')->cascadeOnDelete();
            $table->foreignUuid('doctor_id')->constrained('users')->cascadeOnDelete();
            $table->timestampTz('starts_at');
            $table->timestampTz('ends_at');
            $table->string('status');
            $table->foreignUuid('hold_id')->nullable()->constrained('appointment_holds')->nullOnDelete();
            $table->timestampTz('expires_at');
            $table->timestampTz('requested_at');
            $table->timestampTz('decided_at')->nullable();
            $table->foreignUuid('decided_by')->nullable()->constrained('users')->nullOnDelete();
            $table->timestamps();
            $table->index(['tenant_id', 'status']);
        });

        Schema::create('booking_manage_tokens', function (Blueprint $table) {
            $table->uuid('id')->primary();
            $table->foreignUuid('tenant_id')->constrained('tenants')->cascadeOnDelete();
            $table->foreignUuid('appointment_id')->constrained('appointments')->cascadeOnDelete();
            $table->string('token_hash', 64)->unique();
            $table->timestampTz('expires_at');
            $table->timestampTz('revoked_at')->nullable();
            $table->timestampTz('last_used_at')->nullable();
            $table->timestamps();
        });

        Schema::create('booking_consents', function (Blueprint $table) {
            $table->uuid('id')->primary();
            $table->foreignUuid('tenant_id')->constrained('tenants')->cascadeOnDelete();
            $table->foreignUuid('appointment_id')->constrained('appointments')->cascadeOnDelete();
            $table->string('text_version', 32);
            $table->timestampTz('consented_at');
            $table->string('ip_hash', 64)->nullable();
            $table->string('user_agent_hash', 64)->nullable();
            $table->timestamps();
        });

        Schema::create('staff_notifications', function (Blueprint $table) {
            $table->uuid('id')->primary();
            $table->foreignUuid('tenant_id')->constrained('tenants')->cascadeOnDelete();
            $table->string('type');
            $table->uuid('entity_id')->nullable();
            $table->string('body');
            $table->timestampTz('read_at')->nullable();
            $table->timestampTz('created_at')->useCurrent();
            $table->index(['tenant_id', 'read_at']);
        });

        if (DB::getDriverName() !== 'pgsql') {
            return;
        }

        $overlap = DB::selectOne("
            SELECT count(*) AS total
            FROM appointments a
            JOIN appointments b
              ON a.doctor_id = b.doctor_id
             AND a.id <> b.id
             AND a.status IN ('scheduled', 'pending_confirmation')
             AND b.status IN ('scheduled', 'pending_confirmation')
             AND a.scheduled_at < (b.scheduled_at + (b.duration_minutes * interval '1 minute'))
             AND b.scheduled_at < (a.scheduled_at + (a.duration_minutes * interval '1 minute'))
        ");

        if ((int) ($overlap->total ?? 0) > 0) {
            throw new RuntimeException('Refusing to widen the overlap constraint: existing scheduled rows already overlap.');
        }

        // Some hosts (shared Postgres) do not ship btree_gist. There the trigger
        // prevent_overlapping_doctor_appointments below is the only overlap guard.
        $hasBtreeGist = DB::selectOne("SELECT 1 FROM pg_available_extensions WHERE name = 'btree_gist'") !== null;

        if ($hasBtreeGist) {
            DB::statement('ALTER TABLE appointments DROP CONSTRAINT IF EXISTS no_overlapping_doctor_appointments');
            DB::statement('CREATE EXTENSION IF NOT EXISTS btree_gist');
            DB::statement("
                ALTER TABLE appointments
                ADD CONSTRAINT no_overlapping_doctor_appointments
                EXCLUDE USING gist (
                    doctor_id WITH =,
                    tsrange(scheduled_at, scheduled_at + (duration_minutes * interval '1 minute')) WITH &&
                ) WHERE (status IN ('scheduled', 'pending_confirmation'))
            ");
        }

        DB::unprepared(<<<'SQL'
            CREATE OR REPLACE FUNCTION prevent_overlapping_doctor_appointments()
            RETURNS trigger AS $$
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
                ) THEN
                    RAISE EXCEPTION 'This doctor already has an appointment during this time slot.'
                        USING ERRCODE = '23P01';
                END IF;

                RETURN NEW;
            END;
            $$ LANGUAGE plpgsql;
        SQL);

        foreach (DB::table('tenants')->pluck('id') as $tenantId) {
            $exists = DB::table('patients')
                ->where('tenant_id', $tenantId)
                ->where('is_portal_placeholder', true)
                ->exists();
            if ($exists) {
                continue;
            }

            $now = now();
            DB::table('patients')->insert([
                'id' => (string) Str::uuid(),
                'tenant_id' => $tenantId,
                'full_name' => 'Portal booking',
                'phone' => null,
                'is_portal_placeholder' => true,
                'created_at' => $now,
                'updated_at' => $now,
            ]);
        }
    }

    public function down(): void
    {
        Schema::dropIfExists('staff_notifications');
        Schema::dropIfExists('booking_consents');
        Schema::dropIfExists('booking_manage_tokens');
        Schema::dropIfExists('reschedule_requests');

        DB::table('patients')->where('is_portal_placeholder', true)->delete();

        Schema::table('patients', function (Blueprint $table) {
            $table->unique(['tenant_id', 'phone']);
        });
    }
};
