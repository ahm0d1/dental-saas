<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        Schema::create('audit_events', function (Blueprint $table) {
            $table->uuid('id')->primary();
            $table->foreignUuid('tenant_id')->constrained('tenants')->cascadeOnDelete();
            $table->string('actor_type');
            $table->uuid('actor_id')->nullable();
            $table->string('event_type');
            $table->string('entity_type');
            $table->uuid('entity_id')->nullable();
            $table->jsonb('metadata')->nullable();
            $table->timestampTz('created_at')->useCurrent();

            $table->index(['tenant_id', 'created_at']);
        });

        DB::unprepared(<<<'SQL'
            CREATE OR REPLACE FUNCTION audit_events_immutable()
            RETURNS trigger AS $$
            BEGIN
                RAISE EXCEPTION 'audit_events is append-only'
                    USING ERRCODE = '55000';
            END;
            $$ LANGUAGE plpgsql;

            DROP TRIGGER IF EXISTS audit_events_no_update ON audit_events;
            CREATE TRIGGER audit_events_no_update
            BEFORE UPDATE ON audit_events
            FOR EACH ROW EXECUTE PROCEDURE audit_events_immutable();

            DROP TRIGGER IF EXISTS audit_events_no_delete ON audit_events;
            CREATE TRIGGER audit_events_no_delete
            BEFORE DELETE ON audit_events
            FOR EACH ROW EXECUTE PROCEDURE audit_events_immutable();
        SQL);
    }

    public function down(): void
    {
        DB::unprepared('DROP TRIGGER IF EXISTS audit_events_no_update ON audit_events');
        DB::unprepared('DROP TRIGGER IF EXISTS audit_events_no_delete ON audit_events');
        DB::unprepared('DROP FUNCTION IF EXISTS audit_events_immutable()');
        Schema::dropIfExists('audit_events');
    }
};
