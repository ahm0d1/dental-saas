<?php

namespace Tests\Feature\Admin;

use App\Enums\AppointmentStatus;
use App\Enums\AppointmentType;
use App\Enums\CashMovementType;
use App\Enums\ConsentStatus;
use App\Enums\ExpenseCategory;
use App\Enums\FinancialStatus;
use App\Enums\LabWorkStatus;
use App\Enums\PatientTreatmentStatus;
use App\Enums\PaymentMethod;
use App\Enums\RefundReasonCode;
use App\Enums\RefundType;
use App\Enums\TenantStatus;
use App\Enums\TreatmentCategory;
use App\Enums\TreatmentPlanStatus;
use App\Enums\TreatmentPriority;
use App\Enums\TreatmentScope;
use App\Enums\TreatmentSessionStatus;
use App\Enums\TreatmentToothStatus;
use App\Enums\TreatmentType;
use App\Enums\UserRole;
use App\Enums\WaitlistStatus;
use App\Models\AdminAuditLog;
use App\Models\Appointment;
use App\Models\AuditLog;
use App\Models\CashClosing;
use App\Models\CashHandover;
use App\Models\CashMovement;
use App\Models\ClinicMember;
use App\Models\ClinicRolePermission;
use App\Models\Expense;
use App\Models\InventoryItem;
use App\Models\InventoryTransaction;
use App\Models\Invoice;
use App\Models\InvoiceItem;
use App\Models\Lab;
use App\Models\LabWork;
use App\Models\LabWorkType;
use App\Models\Medicine;
use App\Models\Patient;
use App\Models\PatientTreatment;
use App\Models\PatientTreatmentTooth;
use App\Models\Payment;
use App\Models\Prescription;
use App\Models\PrescriptionItem;
use App\Models\Refund;
use App\Models\Subscription;
use App\Models\Tenant;
use App\Models\ToothNote;
use App\Models\ToothRecord;
use App\Models\TreatmentPlan;
use App\Models\TreatmentSession;
use App\Models\TreatmentTemplate;
use App\Models\User;
use App\Models\WaitlistEntry;
use App\Models\XrayAttachment;
use App\Support\Tenancy\CurrentTenant;
use Illuminate\Support\Carbon;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\File;
use Illuminate\Support\Facades\Storage;
use Illuminate\Support\Str;
use Laravel\Sanctum\Sanctum;
use Tests\TestCase;

class ClinicDeletionTest extends TestCase
{
    use PlatformAdminHelpers;

    public function test_suspend_stamps_suspended_at_and_activate_clears_it(): void
    {
        $this->actingAsPlatformAdmin();
        $clinic = Tenant::factory()->create();

        $this->postJson('/admin/clinics/'.$clinic->id.'/suspend')->assertOk();
        $clinic->refresh();
        $this->assertSame(TenantStatus::INACTIVE, $clinic->status);
        $this->assertNotNull($clinic->suspended_at);

        $this->postJson('/admin/clinics/'.$clinic->id.'/activate')->assertOk();
        $clinic->refresh();
        $this->assertNull($clinic->suspended_at);
    }

    public function test_an_already_inactive_clinic_without_suspended_at_cannot_be_deleted(): void
    {
        $this->actingAsPlatformAdmin();
        $clinic = Tenant::factory()->inactive()->create(['name' => 'Old Clinic']);
        $this->assertNull($clinic->suspended_at);

        $this->deleteJson('/admin/clinics/'.$clinic->id, $this->confirmation($clinic, 'password'))
            ->assertStatus(422)
            ->assertJsonPath('errors.blockers.0', 'not_suspended');

        $this->assertDatabaseHas('tenants', ['id' => $clinic->id]);
    }

    public function test_a_clinic_user_cannot_delete_a_clinic(): void
    {
        $clinic = Tenant::factory()->create(['name' => 'Closed Clinic']);
        $this->actingAsTenantUser($clinic, UserRole::OWNER);

        $this->deleteJson('/admin/clinics/'.$clinic->id, $this->confirmation($clinic, 'password'))
            ->assertForbidden();

        $this->assertDatabaseHas('tenants', ['id' => $clinic->id]);
    }

    public function test_each_guard_rejects_the_delete_and_leaves_the_clinic(): void
    {
        $this->actingAsPlatformAdmin();

        $active = Tenant::factory()->create(['name' => 'Active Clinic']);
        $this->rememberExport($active, now()->subHour());
        $denied = $this->deleteJson('/admin/clinics/'.$active->id, $this->confirmation($active, 'password'))
            ->assertStatus(422);
        $this->assertContains('not_suspended', $denied->json('errors.blockers'));

        $recent = $this->deletableClinic('Recent Clinic');
        $recent->forceFill(['suspended_at' => now()->subDays(3)])->save();
        $this->rememberExport($recent, now()->subHour());
        $this->deleteJson('/admin/clinics/'.$recent->id, $this->confirmation($recent, 'password'))
            ->assertStatus(422);
        $this->assertSame(['suspended_recently'], $this->blockers($recent->id));

        $noExport = $this->deletableClinic('No Export Clinic');
        AdminAuditLog::query()->where('target_id', $noExport->id)->delete();
        $this->deleteJson('/admin/clinics/'.$noExport->id, $this->confirmation($noExport, 'password'))
            ->assertStatus(422);
        $this->assertSame(['export_required'], $this->blockers($noExport->id));

        $exportFirst = $this->deletableClinic('Export First Clinic');
        $exportFirst->forceFill(['suspended_at' => now()->subHours(2)])->save();
        $this->rememberExport($exportFirst, now()->subHours(3));
        $this->deleteJson('/admin/clinics/'.$exportFirst->id, $this->confirmation($exportFirst, 'password'))
            ->assertStatus(422);
        $this->assertEqualsCanonicalizing(['suspended_recently', 'export_required'], $this->blockers($exportFirst->id));

        $staleExport = $this->deletableClinic('Stale Export Clinic');
        $this->rememberExport($staleExport, now()->subDays(2));
        $this->deleteJson('/admin/clinics/'.$staleExport->id, $this->confirmation($staleExport, 'password'))
            ->assertStatus(422);
        $this->assertSame(['export_required'], $this->blockers($staleExport->id));

        $wrongName = $this->deletableClinic('Exact Name Clinic');
        $this->deleteJson('/admin/clinics/'.$wrongName->id, [
            'confirm_name' => 'Wrong Clinic',
            'admin_password' => 'password',
        ])->assertStatus(422)->assertJsonValidationErrors(['confirm_name']);

        $wrongPassword = $this->deletableClinic('Password Clinic');
        $this->deleteJson('/admin/clinics/'.$wrongPassword->id, $this->confirmation($wrongPassword, 'wrong-password'))
            ->assertStatus(422)
            ->assertJsonValidationErrors(['admin_password']);

        foreach ([$active, $recent, $noExport, $exportFirst, $staleExport, $wrongName, $wrongPassword] as $clinic) {
            $this->assertDatabaseHas('tenants', ['id' => $clinic->id]);
        }
    }

    public function test_deletion_state_on_the_clinic_resource_matches_the_guards(): void
    {
        $this->actingAsPlatformAdmin();

        $active = Tenant::factory()->create(['name' => 'Shown Active']);
        $this->getJson('/admin/clinics/'.$active->id)
            ->assertOk()
            ->assertJsonPath('data.suspended_at', null)
            ->assertJsonPath('data.deletion.allowed', false)
            ->assertJsonPath('data.deletion.deletable_at', null)
            ->assertJsonPath('data.deletion.blockers', ['not_suspended', 'export_required']);

        $recent = $this->deletableClinic('Shown Recent');
        $suspendedAt = now()->subDays(2)->startOfSecond();
        $recent->forceFill(['suspended_at' => $suspendedAt])->save();
        $this->rememberExport($recent, now()->subHour());
        $shown = $this->getJson('/admin/clinics/'.$recent->id)->assertOk();
        $shown->assertJsonPath('data.deletion.allowed', false)
            ->assertJsonPath('data.deletion.blockers', ['suspended_recently']);
        $this->assertSame(
            $suspendedAt->copy()->addDays(7)->toIso8601String(),
            $shown->json('data.deletion.deletable_at'),
        );

        $ready = $this->deletableClinic('Shown Ready');
        $this->getJson('/admin/clinics/'.$ready->id)
            ->assertOk()
            ->assertJsonPath('data.deletion.allowed', true)
            ->assertJsonPath('data.deletion.blockers', []);
    }

    public function test_delete_removes_the_clinic_and_keeps_everyone_else(): void
    {
        $admin = $this->actingAsPlatformAdmin();
        Storage::fake('media');
        Storage::fake('avatars');
        $this->app['auth']->forgetGuards();

        $other = Tenant::factory()->create(['name' => 'Other Clinic', 'subdomain' => 'other-clinic']);
        $clinic = Tenant::factory()->create(['name' => 'North Clinic', 'subdomain' => 'north-clinic']);
        $owner = $this->makeClinicUser($clinic, 'owner');
        $doctor = $this->makeClinicUser($clinic, 'doctor');
        $guest = $this->makeClinicUser($other, 'receptionist');
        $this->grantMembership($other, $owner, 'doctor');
        $this->grantMembership($clinic, $guest, 'receptionist');

        $owner->createToken('owner-phone');
        $doctor->createToken('doctor-phone');
        $guest->createToken('guest-phone');
        DB::table('sessions')->insert([
            ['id' => 'session-doctor', 'user_id' => $doctor->id, 'payload' => 'doctor', 'last_activity' => time()],
            ['id' => 'session-guest', 'user_id' => $guest->id, 'payload' => 'guest', 'last_activity' => time()],
        ]);
        DB::table('password_reset_tokens')->insert([
            ['email' => $doctor->email, 'token' => 'doctor-reset', 'created_at' => now()],
            ['email' => $guest->email, 'token' => 'guest-reset', 'created_at' => now()],
        ]);

        $this->seedClinic($clinic, $owner, $doctor);
        app(CurrentTenant::class)->set($other->id);
        Patient::factory()->create(['tenant_id' => $other->id, 'full_name' => 'Other Patient', 'phone' => '01000000001']);
        app(CurrentTenant::class)->clear();

        $this->putFiles($clinic, $doctor, $owner, $other);
        Sanctum::actingAs($admin);
        $before = $this->rowsFor($other->id);
        $clinic->forceFill([
            'status' => TenantStatus::INACTIVE,
            'suspended_at' => now()->subDays(8),
        ])->save();
        $this->rememberExport($clinic, now()->subHour());

        $this->deleteJson('/admin/clinics/'.$clinic->id, $this->confirmation($clinic, 'password'))
            ->assertOk()
            ->assertJsonPath('data.counts.users_deleted', 1)
            ->assertJsonPath('data.counts.users_moved', 1)
            ->assertJsonPath('data.counts.members_detached', 1)
            ->assertJsonPath('data.file_failures', []);

        $this->assertDatabaseMissing('tenants', ['id' => $clinic->id]);
        $after = $this->rowsFor($other->id);
        $this->assertSame($before['users'] + 1, $after['users']);
        unset($before['users'], $after['users']);
        $this->assertSame($before, $after);
        $this->assertSame([], array_filter($this->rowsFor($clinic->id)));

        $moved = User::query()->withoutGlobalScope('tenant')->findOrFail($owner->id);
        $this->assertSame($other->id, $moved->tenant_id);
        $this->assertSame(UserRole::DOCTOR, $moved->role);
        $this->assertNotNull(ClinicMember::query()->where('user_id', $owner->id)->where('clinic_id', $other->id)->first());
        $this->assertNull(ClinicMember::query()->where('user_id', $owner->id)->where('clinic_id', $clinic->id)->first());
        $this->assertSame(0, $this->tokenCount($owner->id));
        $this->assertTrue(Storage::disk('avatars')->exists('tenants/'.$clinic->id.'/users/'.$owner->id.'/photo.jpg'));

        $this->assertNull(User::query()->withoutGlobalScope('tenant')->find($doctor->id));
        $this->assertSame(0, $this->tokenCount($doctor->id));
        $this->assertSame(0, DB::table('sessions')->where('user_id', $doctor->id)->count());
        $this->assertSame(0, DB::table('password_reset_tokens')->where('email', $doctor->email)->count());
        $this->assertFalse(Storage::disk('avatars')->exists('tenants/'.$clinic->id.'/users/'.$doctor->id.'/photo.jpg'));

        $kept = User::query()->withoutGlobalScope('tenant')->findOrFail($guest->id);
        $this->assertSame($other->id, $kept->tenant_id);
        $this->assertSame(UserRole::RECEPTIONIST, $kept->role);
        $this->assertSame(1, $this->tokenCount($guest->id));
        $this->assertSame(1, DB::table('sessions')->where('user_id', $guest->id)->count());
        $this->assertSame(1, DB::table('password_reset_tokens')->where('email', $guest->email)->count());
        $this->assertNull(ClinicMember::query()->where('user_id', $guest->id)->where('clinic_id', $clinic->id)->first());
        $this->assertNotNull(ClinicMember::query()->where('user_id', $guest->id)->where('clinic_id', $other->id)->first());

        $this->assertFalse(Storage::disk('media')->exists('xrays/'.$clinic->id.'/patient/scan.png'));
        $this->assertFalse(Storage::disk('media')->exists('prescriptions/'.$clinic->id.'/patient/sheet.png'));
        $this->assertFalse(Storage::disk('media')->exists('prescription-letterheads/'.$clinic->id.'/letterhead.png'));
        $this->assertTrue(Storage::disk('media')->exists('xrays/'.$other->id.'/patient/scan.png'));
        $this->assertFalse(is_dir(public_path('tenant-logos/'.$clinic->id)));
        $this->assertTrue(is_dir(public_path('tenant-logos/'.$other->id)));

        $log = AdminAuditLog::query()->where('action', 'clinic.deleted')->where('target_id', $clinic->id)->sole();
        $this->assertNull($log->tenant_id);
        $this->assertSame('North Clinic', $log->after_values['name']);
        $this->assertSame('north-clinic', $log->after_values['subdomain']);
        $this->assertSame(1, $log->after_values['counts']['users_deleted']);
        $this->assertSame(1, $log->after_values['counts']['users_moved']);
        $this->assertSame(1, $log->after_values['counts']['members_detached']);
    }

    protected function tearDown(): void
    {
        foreach (Tenant::query()->pluck('id') as $id) {
            File::deleteDirectory(public_path('tenant-logos/'.$id));
        }

        parent::tearDown();
    }

    /**
     * @return array{confirm_name: string, admin_password: string}
     */
    private function confirmation(Tenant $clinic, string $password): array
    {
        return [
            'confirm_name' => $clinic->name,
            'admin_password' => $password,
        ];
    }

    private function deletableClinic(string $name): Tenant
    {
        $clinic = Tenant::factory()->create([
            'name' => $name,
            'status' => TenantStatus::INACTIVE,
            'suspended_at' => now()->subDays(8),
        ]);
        $this->rememberExport($clinic, now()->subHour());

        return $clinic;
    }

    private function rememberExport(Tenant $clinic, Carbon $at): void
    {
        AdminAuditLog::query()->where('target_id', $clinic->id)->where('action', 'clinic.exported')->delete();
        $log = AdminAuditLog::query()->create([
            'action' => 'clinic.exported',
            'target_type' => 'clinic',
            'target_id' => $clinic->id,
            'tenant_id' => $clinic->id,
            'after_values' => ['counts' => []],
        ]);
        $log->forceFill(['created_at' => $at])->save();
    }

    /**
     * @return list<string>
     */
    private function blockers(string $clinicId): array
    {
        $response = $this->getJson('/admin/clinics/'.$clinicId)->assertOk();
        $blockers = $response->json('data.deletion.blockers');
        $this->assertIsArray($blockers);

        return array_values($blockers);
    }

    private function grantMembership(Tenant $clinic, User $user, string $role): void
    {
        $member = ClinicMember::query()->create([
            'clinic_id' => $clinic->id,
            'user_id' => $user->id,
            'is_active' => true,
        ]);
        $roleId = DB::table('roles')->where('name', $role)->value('id');
        $member->roles()->sync([(int) $roleId]);
    }

    private function seedClinic(Tenant $clinic, User $owner, User $doctor): void
    {
        app(CurrentTenant::class)->set($clinic->id);

        $patient = Patient::factory()->create([
            'tenant_id' => $clinic->id,
            'full_name' => 'North Patient',
            'phone' => '01000000002',
        ]);
        $template = TreatmentTemplate::query()->create([
            'name_ar' => 'حشوة',
            'name_en' => 'Filling',
            'category' => TreatmentCategory::MEDICAL,
            'scope' => TreatmentScope::TOOTH,
            'default_price' => 0,
            'estimated_duration_minutes' => 30,
            'is_active' => true,
        ]);
        $plan = TreatmentPlan::query()->create([
            'patient_id' => $patient->id,
            'title' => 'Plan',
            'status' => TreatmentPlanStatus::ACTIVE,
        ]);
        $treatment = PatientTreatment::query()->create([
            'patient_id' => $patient->id,
            'treatment_plan_id' => $plan->id,
            'treatment_template_id' => $template->id,
            'scope' => TreatmentScope::TOOTH,
            'agreed_price' => 100,
            'clinical_status' => PatientTreatmentStatus::PLANNED,
            'financial_status' => FinancialStatus::UNPAID,
            'consent_status' => ConsentStatus::NOT_REQUIRED,
            'treatment_type' => TreatmentType::ORIGINAL,
            'priority' => TreatmentPriority::ROUTINE,
            'dentist_id' => $doctor->id,
            'created_by' => $owner->id,
        ]);
        PatientTreatment::query()->create([
            'patient_id' => $patient->id,
            'treatment_plan_id' => $plan->id,
            'scope' => TreatmentScope::TOOTH,
            'agreed_price' => 50,
            'clinical_status' => PatientTreatmentStatus::PLANNED,
            'financial_status' => FinancialStatus::UNPAID,
            'consent_status' => ConsentStatus::NOT_REQUIRED,
            'treatment_type' => TreatmentType::RETREATMENT,
            'parent_treatment_id' => $treatment->id,
            'priority' => TreatmentPriority::ROUTINE,
        ]);
        $tooth = PatientTreatmentTooth::query()->create([
            'patient_treatment_id' => $treatment->id,
            'tooth_number' => 11,
            'status' => TreatmentToothStatus::PLANNED,
            'price' => 100,
        ]);
        $appointment = Appointment::factory()->create([
            'patient_id' => $patient->id,
            'doctor_id' => $doctor->id,
            'created_by' => $owner->id,
            'treatment_plan_id' => $plan->id,
            'service_id' => $template->id,
            'scheduled_at' => $this->scheduledAtWithinClinicHours(),
            'duration_minutes' => 30,
            'status' => AppointmentStatus::SCHEDULED,
            'appointment_type' => AppointmentType::TREATMENT_VISIT,
        ]);
        TreatmentSession::query()->create([
            'patient_treatment_id' => $treatment->id,
            'appointment_id' => $appointment->id,
            'dentist_id' => $doctor->id,
            'session_date' => now(),
            'status' => TreatmentSessionStatus::SCHEDULED,
        ]);
        ToothNote::query()->create([
            'patient_id' => $patient->id,
            'patient_treatment_tooth_id' => $tooth->id,
            'tooth_number' => 11,
            'body' => 'Watch this tooth.',
        ]);
        ToothRecord::factory()->create([
            'patient_id' => $patient->id,
            'appointment_id' => $appointment->id,
            'recorded_by' => $doctor->id,
            'tooth_number' => 12,
        ]);
        $invoice = Invoice::factory()->create([
            'patient_id' => $patient->id,
            'created_by' => $owner->id,
            'total_amount' => 100,
        ]);
        $item = InvoiceItem::factory()->create([
            'invoice_id' => $invoice->id,
            'patient_treatment_id' => $treatment->id,
            'patient_treatment_tooth_id' => $tooth->id,
            'appointment_id' => null,
            'description' => 'Filling',
            'price' => 100,
            'quantity' => 1,
        ]);
        $payment = Payment::factory()->create([
            'invoice_id' => $invoice->id,
            'received_by' => $owner->id,
            'amount' => 100,
        ]);
        $payment->delete();
        $item->delete();
        Refund::factory()->create([
            'invoice_id' => $invoice->id,
            'refunded_by' => $owner->id,
            'amount' => 10,
            'type' => RefundType::PARTIAL,
            'reason_code' => RefundReasonCode::DUPLICATE_PAYMENT,
        ]);
        $prescription = Prescription::factory()->create([
            'tenant_id' => $clinic->id,
            'patient_id' => $patient->id,
            'doctor_id' => $doctor->id,
            'image_path' => 'prescriptions/'.$clinic->id.'/patient/sheet.png',
        ]);
        PrescriptionItem::query()->create([
            'prescription_id' => $prescription->id,
            'name' => 'Amoxicillin',
            'dose' => '500 mg',
            'frequency' => '3 times a day',
            'duration' => '5 days',
            'sort_order' => 1,
        ]);
        $lab = Lab::factory()->create(['tenant_id' => $clinic->id, 'name' => 'North Lab', 'phone' => '01000000003']);
        LabWorkType::factory()->create(['tenant_id' => $clinic->id, 'name' => 'Crown']);
        LabWork::factory()->create([
            'tenant_id' => $clinic->id,
            'patient_id' => $patient->id,
            'lab_id' => $lab->id,
            'description' => 'Crown',
            'status' => LabWorkStatus::AT_LAB,
        ]);
        XrayAttachment::factory()->create([
            'patient_id' => $patient->id,
            'appointment_id' => $appointment->id,
            'uploaded_by' => $doctor->id,
            'file_url' => 'xrays/'.$clinic->id.'/patient/scan.png',
        ]);
        $stock = InventoryItem::factory()->create(['tenant_id' => $clinic->id, 'name' => 'Gloves']);
        InventoryTransaction::factory()->create([
            'tenant_id' => $clinic->id,
            'inventory_item_id' => $stock->id,
            'performed_by' => $owner->id,
        ]);
        Expense::query()->create([
            'category' => ExpenseCategory::OTHER,
            'title' => 'Supplies',
            'amount' => 25,
            'method' => PaymentMethod::CASH,
            'created_by' => $owner->id,
        ]);
        CashMovement::query()->create([
            'type' => CashMovementType::CASH_IN,
            'amount' => 40,
            'created_by' => $owner->id,
        ]);
        CashClosing::factory()->create([
            'business_date' => now()->subDay()->toDateString(),
            'opening_cash' => 0,
            'expected_cash' => 0,
            'closed_by' => $owner->id,
        ]);
        CashHandover::query()->create([
            'business_date' => now()->toDateString(),
            'handed_by' => $owner->id,
            'handed_at' => now(),
            'expected_cash' => 40,
            'handed_cash' => 40,
        ]);
        WaitlistEntry::factory()->create([
            'patient_id' => $patient->id,
            'created_by' => $owner->id,
            'status' => WaitlistStatus::WAITING,
        ]);
        Medicine::factory()->create(['tenant_id' => $clinic->id, 'name' => 'North Amoxicillin']);
        DB::table('idempotency_keys')->insert([
            'id' => (string) Str::uuid(),
            'tenant_id' => $clinic->id,
            'user_id' => $owner->id,
            'key' => 'clinic-delete',
            'request_hash' => str_repeat('b', 64),
            'created_at' => now(),
        ]);
        AuditLog::factory()->create([
            'user_id' => $owner->id,
            'auditable_id' => $patient->id,
        ]);
        Subscription::factory()->create(['tenant_id' => $clinic->id]);
        ClinicRolePermission::query()->create([
            'tenant_id' => $clinic->id,
            'role' => 'doctor',
            'permissions' => ['patients.view' => true],
        ]);
        $clinic->forceFill([
            'logo_path' => 'tenant-logos/'.$clinic->id.'/logo.png',
            'prescription_letterhead_path' => 'prescription-letterheads/'.$clinic->id.'/letterhead.png',
        ])->save();

        app(CurrentTenant::class)->clear();
    }

    private function putFiles(Tenant $clinic, User $doctor, User $owner, Tenant $other): void
    {
        Storage::disk('media')->put('xrays/'.$clinic->id.'/patient/scan.png', 'scan');
        Storage::disk('media')->put('prescriptions/'.$clinic->id.'/patient/sheet.png', 'sheet');
        Storage::disk('media')->put('prescription-letterheads/'.$clinic->id.'/letterhead.png', 'head');
        Storage::disk('media')->put('xrays/'.$other->id.'/patient/scan.png', 'other');
        Storage::disk('avatars')->put('tenants/'.$clinic->id.'/users/'.$doctor->id.'/photo.jpg', 'doctor');
        Storage::disk('avatars')->put('tenants/'.$clinic->id.'/users/'.$owner->id.'/photo.jpg', 'owner');

        File::ensureDirectoryExists(public_path('tenant-logos/'.$clinic->id));
        File::put(public_path('tenant-logos/'.$clinic->id.'/logo.png'), 'logo');
        File::ensureDirectoryExists(public_path('tenant-logos/'.$other->id));
        File::put(public_path('tenant-logos/'.$other->id.'/logo.png'), 'other');
    }

    /**
     * @return array<string, int>
     */
    private function rowsFor(string $tenantId): array
    {
        $tables = DB::table('information_schema.columns as columns')
            ->join('information_schema.tables as tables', function ($join): void {
                $join->on('tables.table_schema', '=', 'columns.table_schema')
                    ->on('tables.table_name', '=', 'columns.table_name');
            })
            ->where('columns.table_schema', DB::raw('current_schema()'))
            ->where('columns.column_name', 'tenant_id')
            ->where('tables.table_type', 'BASE TABLE')
            ->orderBy('columns.table_name')
            ->pluck('columns.table_name');

        $counts = [];

        foreach ($tables as $table) {
            $counts[(string) $table] = DB::table((string) $table)->where('tenant_id', $tenantId)->count();
        }

        return $counts;
    }

    private function tokenCount(string $userId): int
    {
        return DB::table('personal_access_tokens')
            ->where('tokenable_type', User::class)
            ->where('tokenable_id', $userId)
            ->count();
    }
}
