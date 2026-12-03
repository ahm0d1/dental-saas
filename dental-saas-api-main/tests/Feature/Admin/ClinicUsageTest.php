<?php

namespace Tests\Feature\Admin;

use App\Enums\ConsentStatus;
use App\Enums\FinancialStatus;
use App\Enums\TreatmentPriority;
use App\Enums\TreatmentScope;
use App\Enums\TreatmentType;
use App\Models\AdminUser;
use App\Models\Appointment;
use App\Models\Invoice;
use App\Models\Patient;
use App\Models\PatientTreatment;
use App\Models\Payment;
use App\Models\Tenant;
use App\Models\User;
use App\Support\Tenancy\CurrentTenant;
use Illuminate\Support\Carbon;
use Illuminate\Support\Facades\DB;
use Tests\TestCase;

class ClinicUsageTest extends TestCase
{
    use PlatformAdminHelpers;

    public function test_admin_receives_usage_counts_for_every_clinic(): void
    {
        Carbon::setTestNow(Carbon::parse('2026-11-08 12:00:00'));

        try {
            $now = now();
            $busy = Tenant::factory()->create(['name' => 'Busy Clinic', 'subdomain' => 'busy-clinic']);
            $quiet = Tenant::factory()->create(['name' => 'Quiet Clinic', 'subdomain' => 'quiet-clinic']);
            $empty = Tenant::factory()->create(['name' => 'Empty Clinic', 'subdomain' => 'empty-clinic']);

            $ownerSeenAt = $now->copy()->subHours(6);
            $this->seedBusyClinic($busy, $now, $ownerSeenAt);
            $this->seedQuietClinic($quiet, $now);

            $admin = AdminUser::factory()->create();
            $admin->createToken('admin-console');
            DB::table('personal_access_tokens')
                ->where('tokenable_id', $admin->id)
                ->update(['last_used_at' => $now->copy()->subMinute()]);

            $this->actingAsPlatformAdmin();

            $response = $this->getJson('/admin/clinics/usage')->assertOk();
            $rows = $response->json('data');
            $this->assertCount(3, $rows);

            $busyRow = $this->rowFor($rows, $busy->id);
            $quietRow = $this->rowFor($rows, $quiet->id);
            $emptyRow = $this->rowFor($rows, $empty->id);

            $this->assertSame([
                'appointments' => 0,
                'patients' => 1,
                'invoices' => 1,
                'payments' => 0,
                'patient_treatments' => 1,
            ], $busyRow['counts_7d']);
            $this->assertSame([
                'appointments' => 1,
                'patients' => 2,
                'invoices' => 1,
                'payments' => 1,
                'patient_treatments' => 1,
            ], $busyRow['counts_30d']);
            $this->assertSame(2, $busyRow['active_users_count']);
            $this->assertTrue(Carbon::parse($busyRow['last_activity_at'])->equalTo($ownerSeenAt));

            $this->assertSame([
                'appointments' => 1,
                'patients' => 0,
                'invoices' => 0,
                'payments' => 0,
                'patient_treatments' => 0,
            ], $quietRow['counts_7d']);
            $this->assertSame($quietRow['counts_7d'], $quietRow['counts_30d']);
            $this->assertSame(0, $quietRow['active_users_count']);
            $this->assertTrue(Carbon::parse($quietRow['last_activity_at'])->equalTo($now->copy()->subDay()));

            $this->assertSame(0, $emptyRow['active_users_count']);
            $this->assertNull($emptyRow['last_activity_at']);
            $this->assertSame([
                'appointments' => 0,
                'patients' => 0,
                'invoices' => 0,
                'payments' => 0,
                'patient_treatments' => 0,
            ], $emptyRow['counts_7d']);
            $this->assertSame($emptyRow['counts_7d'], $emptyRow['counts_30d']);

            $shown = $this->getJson('/admin/clinics/'.$busy->id)->assertOk()->json('data.last_activity_at');
            $this->assertTrue(Carbon::parse($shown)->equalTo(Carbon::parse($busyRow['last_activity_at'])));
            $this->assertArrayNotHasKey('last_activity_at', $this->getJson('/admin/clinics')->assertOk()->json('data.items.0'));

            $encoded = json_encode($rows);
            $this->assertIsString($encoded);
            foreach (['ZzHiddenPatient', '01055550001', 'secret-chart-note', 'secret-diagnosis', 'full_name', 'medical_history'] as $needle) {
                $this->assertStringNotContainsString($needle, $encoded);
            }
        } finally {
            Carbon::setTestNow();
        }
    }

    public function test_clinic_user_cannot_read_usage(): void
    {
        $this->actingAsTenantUser();

        $this->getJson('/admin/clinics/usage')->assertForbidden();
    }

    public function test_guest_cannot_read_usage(): void
    {
        $this->getJson('/admin/clinics/usage')->assertUnauthorized();
    }

    private function seedBusyClinic(Tenant $clinic, Carbon $now, Carbon $ownerSeenAt): void
    {
        app(CurrentTenant::class)->set($clinic->id);

        $owner = User::factory()->owner()->create();
        $recentDoctor = User::factory()->doctor()->create();
        $idleDoctor = User::factory()->doctor()->create();
        $suspendedMember = User::factory()->receptionist()->create();
        $deactivated = User::factory()->receptionist()->create(['is_active' => false]);

        DB::table('clinic_members')->where('user_id', $suspendedMember->id)->update(['is_active' => false]);

        $this->stampToken($owner, $ownerSeenAt);
        $this->stampToken($recentDoctor, $now->copy()->subDays(29));
        $this->stampToken($idleDoctor, $now->copy()->subDays(40));
        $this->stampToken($suspendedMember, $now->copy()->subDays(2));
        $this->stampToken($deactivated, $now->copy()->subDay());

        $recentPatient = Patient::factory()->create([
            'tenant_id' => $clinic->id,
            'full_name' => 'ZzHiddenPatient',
            'phone' => '01055550001',
            'notes' => 'secret-chart-note',
        ]);
        $monthPatient = Patient::factory()->create(['tenant_id' => $clinic->id]);
        $oldPatient = Patient::factory()->create(['tenant_id' => $clinic->id]);
        $this->stamp('patients', $recentPatient->id, $now->copy()->subDays(3));
        $this->stamp('patients', $monthPatient->id, $now->copy()->subDays(12));
        $this->stamp('patients', $oldPatient->id, $now->copy()->subDays(45));

        $appointment = Appointment::factory()->create([
            'patient_id' => $recentPatient->id,
            'doctor_id' => $recentDoctor->id,
            'created_by' => $owner->id,
        ]);
        $this->stamp('appointments', $appointment->id, $now->copy()->subDays(20), $now->copy()->subDays(2));

        $invoice = Invoice::factory()->create([
            'patient_id' => $recentPatient->id,
            'created_by' => $owner->id,
        ]);
        DB::table('invoices')->where('id', $invoice->id)->update([
            'created_at' => $now->copy()->subDay(),
            'updated_at' => $now->copy()->subDay(),
            'deleted_at' => $now,
        ]);

        $payment = Payment::factory()->create([
            'invoice_id' => $invoice->id,
            'received_by' => $owner->id,
        ]);
        DB::table('payments')->where('id', $payment->id)->update([
            'created_at' => $now->copy()->subDays(8),
            'updated_at' => $now->copy()->subDays(8),
            'deleted_at' => $now,
        ]);

        $recentTreatment = $this->treatment($recentPatient, 'secret-diagnosis');
        $oldTreatment = $this->treatment($oldPatient, 'older-diagnosis');
        $this->stamp('patient_treatments', $recentTreatment->id, $now->copy()->subDays(4));
        $this->stamp('patient_treatments', $oldTreatment->id, $now->copy()->subDays(40));

        app(CurrentTenant::class)->clear();
    }

    private function seedQuietClinic(Tenant $clinic, Carbon $now): void
    {
        app(CurrentTenant::class)->set($clinic->id);

        $doctor = User::factory()->doctor()->create();
        $patient = Patient::factory()->create(['tenant_id' => $clinic->id, 'full_name' => 'Quiet Patient']);
        $this->stamp('patients', $patient->id, $now->copy()->subDays(40));

        $appointment = Appointment::factory()->create([
            'patient_id' => $patient->id,
            'doctor_id' => $doctor->id,
            'created_by' => $doctor->id,
        ]);
        $this->stamp('appointments', $appointment->id, $now->copy()->subDay());

        app(CurrentTenant::class)->clear();
    }

    private function treatment(Patient $patient, string $diagnosis): PatientTreatment
    {
        return PatientTreatment::query()->create([
            'patient_id' => $patient->id,
            'scope' => TreatmentScope::TOOTH,
            'agreed_price' => 80,
            'clinical_status' => 'planned',
            'financial_status' => FinancialStatus::UNPAID,
            'consent_status' => ConsentStatus::NOT_REQUIRED,
            'treatment_type' => TreatmentType::ORIGINAL,
            'priority' => TreatmentPriority::ROUTINE,
            'diagnosis' => $diagnosis,
        ]);
    }

    private function stampToken(User $user, Carbon $lastUsedAt): void
    {
        $user->createToken('phone');
        DB::table('personal_access_tokens')
            ->where('tokenable_id', $user->id)
            ->update(['last_used_at' => $lastUsedAt]);
    }

    private function stamp(string $table, string $id, Carbon $createdAt, ?Carbon $updatedAt = null): void
    {
        DB::table($table)->where('id', $id)->update([
            'created_at' => $createdAt,
            'updated_at' => $updatedAt ?? $createdAt,
        ]);
    }

    /**
     * @param  list<array<string, mixed>>  $rows
     * @return array<string, mixed>
     */
    private function rowFor(array $rows, string $tenantId): array
    {
        foreach ($rows as $row) {
            if ($row['tenant_id'] === $tenantId) {
                $this->assertSame(
                    ['tenant_id', 'last_activity_at', 'active_users_count', 'counts_7d', 'counts_30d'],
                    array_keys($row),
                );

                return $row;
            }
        }

        $this->fail('Missing usage row for '.$tenantId);
    }
}
