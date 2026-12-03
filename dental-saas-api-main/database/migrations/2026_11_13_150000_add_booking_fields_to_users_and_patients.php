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
        Schema::table('users', function (Blueprint $table) {
            $table->uuid('public_id')->nullable()->unique();
            $table->boolean('accepts_online_booking')->default(false);
        });

        foreach (DB::table('users')->whereNull('public_id')->pluck('id') as $id) {
            DB::table('users')->where('id', $id)->update([
                'public_id' => (string) Str::uuid(),
            ]);
        }

        DB::statement('ALTER TABLE users ALTER COLUMN public_id SET NOT NULL');

        Schema::table('patients', function (Blueprint $table) {
            $table->string('phone_e164')->nullable()->index();
            $table->boolean('whatsapp_opt_in')->nullable();
            $table->timestampTz('whatsapp_opt_in_at')->nullable();
            $table->string('whatsapp_opt_in_source')->nullable();
            $table->foreignUuid('whatsapp_opt_in_by_user_id')->nullable()->constrained('users')->nullOnDelete();
            $table->boolean('is_portal_placeholder')->default(false);
            $table->index(['tenant_id', 'is_portal_placeholder']);
        });
    }

    public function down(): void
    {
        Schema::table('patients', function (Blueprint $table) {
            $table->dropIndex(['tenant_id', 'is_portal_placeholder']);
            $table->dropConstrainedForeignId('whatsapp_opt_in_by_user_id');
            $table->dropColumn([
                'phone_e164',
                'whatsapp_opt_in',
                'whatsapp_opt_in_at',
                'whatsapp_opt_in_source',
                'is_portal_placeholder',
            ]);
        });

        Schema::table('users', function (Blueprint $table) {
            $table->dropUnique(['public_id']);
            $table->dropColumn(['public_id', 'accepts_online_booking']);
        });
    }
};
