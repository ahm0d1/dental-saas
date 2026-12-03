<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

/**
 * Postgres does not index foreign keys. A delete checks each referencing
 * column on its own, and an index that starts with tenant_id cannot be used.
 */
return new class extends Migration
{
    /**
     * @var array<string, list<string>>
     */
    private const COLUMNS = [
        'admin_audit_logs' => ['admin_user_id'],
        'appointments' => [
            'booked_doctor_id',
            'created_by',
            'doctor_id',
            'patient_id',
            'service_id',
            'treatment_plan_id',
        ],
        'audit_logs' => ['user_id'],
        'cash_closings' => ['closed_by', 'counted_by'],
        'cash_handovers' => ['handed_by', 'received_by'],
        'cash_movements' => ['created_by'],
        'clinic_member_role' => ['role_id'],
        'expenses' => ['created_by'],
        'idempotency_keys' => ['user_id'],
        'inventory_transactions' => ['inventory_item_id', 'performed_by'],
        'invoice_items' => [
            'appointment_id',
            'invoice_id',
            'patient_treatment_id',
            'patient_treatment_tooth_id',
            'voided_by',
        ],
        'invoices' => ['appointment_id', 'created_by', 'patient_id', 'treatment_plan_id'],
        'lab_works' => ['lab_id', 'patient_id'],
        'patient_treatments' => [
            'created_by',
            'dentist_id',
            'parent_treatment_id',
            'patient_id',
            'treatment_plan_id',
            'treatment_template_id',
        ],
        'payments' => ['invoice_id', 'received_by'],
        'prescription_items' => ['medicine_id', 'prescription_id'],
        'prescriptions' => ['appointment_id', 'doctor_id', 'patient_id'],
        'refunds' => ['invoice_item_id', 'refunded_by'],
        'tooth_notes' => ['created_by', 'patient_id', 'patient_treatment_tooth_id'],
        'tooth_records' => ['appointment_id', 'patient_id', 'recorded_by'],
        'treatment_plans' => ['patient_id'],
        'treatment_sessions' => ['appointment_id', 'dentist_id', 'patient_treatment_id'],
        'waitlist_entries' => [
            'appointment_id',
            'created_by',
            'patient_id',
            'preferred_doctor_id',
            'treatment_template_id',
        ],
        'xray_attachments' => ['appointment_id', 'patient_id', 'uploaded_by'],
    ];

    public function up(): void
    {
        foreach (self::COLUMNS as $table => $columns) {
            Schema::table($table, function (Blueprint $blueprint) use ($columns): void {
                foreach ($columns as $column) {
                    $blueprint->index($column);
                }
            });
        }
    }

    public function down(): void
    {
        foreach (self::COLUMNS as $table => $columns) {
            Schema::table($table, function (Blueprint $blueprint) use ($table, $columns): void {
                foreach ($columns as $column) {
                    $blueprint->dropIndex($table.'_'.$column.'_index');
                }
            });
        }
    }
};
