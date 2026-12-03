<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

/**
 * Foreign keys added with the booking portal and WhatsApp work that no index leads.
 * Without them every parent delete (clinic, appointment, user) scans these tables.
 */
return new class extends Migration
{
    /**
     * @var array<string, list<string>>
     */
    private array $columns = [
        'patients' => ['whatsapp_opt_in_by_user_id'],
        'appointments' => ['confirmed_by'],
        'appointment_holds' => ['tenant_id', 'appointment_id'],
        'clinic_booking_slug_history' => ['tenant_id'],
        'clinic_closures' => ['tenant_id'],
        'clinic_breaks' => ['tenant_id'],
        'reschedule_requests' => ['appointment_id', 'doctor_id', 'hold_id', 'decided_by'],
        'booking_manage_tokens' => ['tenant_id', 'appointment_id'],
        'booking_consents' => ['tenant_id', 'appointment_id'],
        'abuse_events' => ['tenant_id'],
    ];

    public function up(): void
    {
        foreach ($this->columns as $table => $columns) {
            Schema::table($table, function (Blueprint $blueprint) use ($columns): void {
                foreach ($columns as $column) {
                    $blueprint->index($column);
                }
            });
        }
    }

    public function down(): void
    {
        foreach ($this->columns as $table => $columns) {
            Schema::table($table, function (Blueprint $blueprint) use ($columns): void {
                foreach ($columns as $column) {
                    $blueprint->dropIndex([$column]);
                }
            });
        }
    }
};
