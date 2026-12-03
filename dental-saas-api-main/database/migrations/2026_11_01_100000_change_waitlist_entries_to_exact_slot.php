<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        Schema::table('waitlist_entries', function (Blueprint $table): void {
            $table->dropColumn([
                'preferred_weekdays',
                'preferred_time_from',
                'preferred_time_to',
                'earliest_date',
            ]);
        });

        Schema::table('waitlist_entries', function (Blueprint $table): void {
            $table->date('preferred_date');
            $table->time('preferred_time');
            $table->index(['tenant_id', 'preferred_date', 'status']);
        });
    }

    public function down(): void
    {
        Schema::table('waitlist_entries', function (Blueprint $table): void {
            $table->dropIndex(['tenant_id', 'preferred_date', 'status']);
        });

        Schema::table('waitlist_entries', function (Blueprint $table): void {
            $table->dropColumn(['preferred_date', 'preferred_time']);
        });

        Schema::table('waitlist_entries', function (Blueprint $table): void {
            $table->json('preferred_weekdays')->nullable();
            $table->time('preferred_time_from')->nullable();
            $table->time('preferred_time_to')->nullable();
            $table->date('earliest_date')->nullable();
        });
    }
};
