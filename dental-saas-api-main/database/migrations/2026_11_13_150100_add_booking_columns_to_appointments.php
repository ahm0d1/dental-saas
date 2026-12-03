<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        Schema::table('appointments', function (Blueprint $table) {
            $table->string('source')->default('staff');
            $table->string('visit_type_key')->nullable();
            $table->timestampTz('end_at')->nullable();
            $table->timestampTz('pending_expires_at')->nullable();
            $table->timestampTz('confirmed_at')->nullable();
            $table->foreignUuid('confirmed_by')->nullable()->constrained('users')->nullOnDelete();
            $table->timestampTz('cancelled_at')->nullable();
            $table->string('cancelled_by_type')->nullable();
            $table->text('cancel_reason')->nullable();
            $table->string('submitted_name')->nullable();
            $table->string('submitted_phone_e164', 20)->nullable();
            $table->string('submission_hash', 64)->nullable();
            $table->unsignedInteger('reschedule_count')->default(0);
            $table->timestampTz('reminder_due_at')->nullable();
            $table->timestampTz('reminder_for_start_at')->nullable();
            $table->string('reminder_state')->default('none');
        });

        DB::statement("
            UPDATE appointments
            SET end_at = (scheduled_at AT TIME ZONE 'UTC') + (duration_minutes * interval '1 minute')
            WHERE end_at IS NULL
        ");
        DB::statement('ALTER TABLE appointments ALTER COLUMN end_at SET NOT NULL');

        DB::unprepared(<<<'SQL'
            CREATE OR REPLACE FUNCTION sync_appointment_end_at()
            RETURNS trigger AS $$
            BEGIN
                NEW.end_at := (NEW.scheduled_at AT TIME ZONE 'UTC')
                    + (NEW.duration_minutes * interval '1 minute');
                RETURN NEW;
            END;
            $$ LANGUAGE plpgsql;

            DROP TRIGGER IF EXISTS sync_appointment_end_at ON appointments;
            CREATE TRIGGER sync_appointment_end_at
            BEFORE INSERT OR UPDATE OF scheduled_at, duration_minutes ON appointments
            FOR EACH ROW EXECUTE PROCEDURE sync_appointment_end_at();
        SQL);
    }

    public function down(): void
    {
        DB::unprepared('DROP TRIGGER IF EXISTS sync_appointment_end_at ON appointments');
        DB::unprepared('DROP FUNCTION IF EXISTS sync_appointment_end_at()');

        Schema::table('appointments', function (Blueprint $table) {
            $table->dropConstrainedForeignId('confirmed_by');
            $table->dropColumn([
                'source',
                'visit_type_key',
                'end_at',
                'pending_expires_at',
                'confirmed_at',
                'cancelled_at',
                'cancelled_by_type',
                'cancel_reason',
                'submitted_name',
                'submitted_phone_e164',
                'submission_hash',
                'reschedule_count',
                'reminder_due_at',
                'reminder_for_start_at',
                'reminder_state',
            ]);
        });
    }
};
