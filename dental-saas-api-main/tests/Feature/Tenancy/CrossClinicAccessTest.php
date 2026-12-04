<?php

namespace Tests\Feature\Tenancy;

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
use App\Enums\TreatmentCategory;
use App\Enums\TreatmentPlanStatus;
use App\Enums\TreatmentPriority;
use App\Enums\TreatmentScope;
use App\Enums\TreatmentSessionStatus;
use App\Enums\TreatmentToothStatus;
use App\Enums\TreatmentType;
use App\Enums\WaitlistStatus;
use App\Models\Appointment;
use App\Models\CashHandover;
use App\Models\CashMovement;
use App\Models\Expense;
use App\Models\InventoryItem;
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
use App\Models\Refund;
use App\Models\RescheduleRequest;
use App\Models\Tenant;
use App\Models\ToothNote;
use App\Models\TreatmentPlan;
use App\Models\TreatmentSession;
use App\Models\TreatmentTemplate;
use App\Models\User;
use App\Models\WaitlistEntry;
use App\Models\WhatsappMessage;
use App\Models\XrayAttachment;
use App\Support\Tenancy\CurrentTenant;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Routing\Route;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Route as Router;
use Laravel\Sanctum\Sanctum;
use Tests\TestCase;

/**
 * The owner of clinic A calls every clinic endpoint that takes a record id, with the
 * ids of clinic B's records. Every call must answer 404 and leave clinic B's rows as
 * they were. Many policies trust the tenant-scoped route binding (the owner passes
 * before() without a tenant compare), so this test is what keeps that guarantee.
 */
class CrossClinicAccessTest extends TestCase
{
    use RefreshDatabase;

    /** Route parameters that are not records (dates, import jobs, role names). */
    private const NON_RECORD_PARAMS = ['date', 'job', 'role'];

    private Tenant $clinicA;

    private Tenant $clinicB;

    private User $ownerA;

    protected function setUp(): void
    {
        parent::setUp();

        $this->clinicA = Tenant::factory()->create();
        $this->clinicB = Tenant::factory()->create();

        app(CurrentTenant::class)->set($this->clinicA->id);
        $this->ownerA = User::factory()->owner()->create();
        app(CurrentTenant::class)->clear();
    }

    public function test_every_record_endpoint_returns_404_for_another_clinics_record(): void
    {
        $ids = $this->seedClinicB();
        $before = $this->snapshotClinicB();

        Sanctum::actingAs($this->ownerA, ['*']);

        $checked = 0;
        $failures = [];

        foreach ($this->clinicRoutes() as $route) {
            $params = $route->parameterNames();

            if (array_intersect($params, self::NON_RECORD_PARAMS) !== []) {
                continue;
            }

            $missing = array_diff($params, array_keys($ids));
            $this->assertSame([], array_values($missing), "No clinic B record for {$route->uri()}: add it to seedClinicB().");

            $uri = $route->uri();
            foreach ($params as $param) {
                $uri = str_replace('{'.$param.'}', $ids[$param], $uri);
            }

            foreach (array_diff($route->methods(), ['HEAD']) as $method) {
                $status = $this->json($method, '/'.$uri)->status();
                $checked++;

                if ($status !== 404) {
                    $failures[] = "{$method} /{$route->uri()} → {$status}";
                }
            }
        }

        $this->assertSame([], $failures, "Cross-clinic calls that did not answer 404:\n".implode("\n", $failures));
        $this->assertGreaterThan(80, $checked, 'The route sweep ran far fewer calls than expected.');
        $this->assertEquals($before, $this->snapshotClinicB(), 'A cross-clinic call changed clinic B data.');
    }

    public function test_resend_rejects_another_clinics_whatsapp_message_on_an_own_appointment(): void
    {
        $ids = $this->seedClinicB();

        app(CurrentTenant::class)->set($this->clinicA->id);
        $patient = Patient::factory()->create();
        $doctor = User::factory()->doctor()->create();
        $appointment = Appointment::factory()->create(['patient_id' => $patient->id, 'doctor_id' => $doctor->id]);
        app(CurrentTenant::class)->clear();

        Sanctum::actingAs($this->ownerA, ['*']);

        $this->postJson("/api/v1/appointments/{$appointment->id}/whatsapp/{$ids['message']}/resend")->assertNotFound();
        $this->assertSame('failed', WhatsappMessage::query()->whereKey($ids['message'])->value('status'));
    }

    /**
     * @return list<Route>
     */
    private function clinicRoutes(): array
    {
        return array_values(array_filter(
            Router::getRoutes()->getRoutes(),
            fn (Route $route): bool => str_starts_with($route->uri(), 'api/v1/') && $route->parameterNames() !== [],
        ));
    }

    /**
     * Every row of clinic B in the tables the seed touched, to prove nothing changed.
     *
     * @return array<string, list<array<string, mixed>>>
     */
    private function snapshotClinicB(): array
    {
        $tables = [
            'patients', 'appointments', 'treatment_templates', 'treatment_plans', 'patient_treatments',
            'patient_treatment_teeth', 'treatment_sessions', 'tooth_notes', 'invoices', 'invoice_items',
            'payments', 'refunds', 'prescriptions', 'labs', 'lab_works', 'lab_work_types', 'xray_attachments',
            'inventory_items', 'expenses', 'cash_movements', 'cash_handovers', 'waitlist_entries', 'medicines',
            'reschedule_requests', 'whatsapp_messages', 'users',
        ];

        $snapshot = [];
        foreach ($tables as $table) {
            $snapshot[$table] = DB::table($table)
                ->where('tenant_id', $this->clinicB->id)
                ->orderBy('id')
                ->get()
                ->map(fn ($row) => (array) $row)
                ->all();
        }

        return $snapshot;
    }

    /**
     * @return array<string, string> route parameter name => clinic B record id
     */
    private function seedClinicB(): array
    {
        app(CurrentTenant::class)->set($this->clinicB->id);

        $owner = User::factory()->owner()->create();
        $doctor = User::factory()->doctor()->create();
        $patient = Patient::factory()->create();
        $template = TreatmentTemplate::query()->create([
            'name_ar' => 'حشوة',
            'name_en' => 'Filling',
            'category' => TreatmentCategory::MEDICAL,
            'scope' => TreatmentScope::TOOTH,
            'default_price' => 100,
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
            'service_id' => $template->id,
            'status' => AppointmentStatus::SCHEDULED,
            'appointment_type' => AppointmentType::TREATMENT_VISIT,
        ]);
        $session = TreatmentSession::query()->create([
            'patient_treatment_id' => $treatment->id,
            'appointment_id' => $appointment->id,
            'dentist_id' => $doctor->id,
            'session_date' => now(),
            'status' => TreatmentSessionStatus::SCHEDULED,
        ]);
        $note = ToothNote::query()->create([
            'patient_id' => $patient->id,
            'patient_treatment_tooth_id' => $tooth->id,
            'tooth_number' => 11,
            'body' => 'Watch this tooth.',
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
            'amount' => 50,
        ]);
        $refund = Refund::factory()->create([
            'invoice_id' => $invoice->id,
            'refunded_by' => $owner->id,
            'amount' => 10,
            'type' => RefundType::PARTIAL,
            'reason_code' => RefundReasonCode::DUPLICATE_PAYMENT,
        ]);
        $prescription = Prescription::factory()->create([
            'patient_id' => $patient->id,
            'doctor_id' => $doctor->id,
        ]);
        $lab = Lab::factory()->create(['name' => 'B Lab', 'phone' => '01000000003']);
        $labWorkType = LabWorkType::factory()->create(['name' => 'Crown']);
        $labWork = LabWork::factory()->create([
            'patient_id' => $patient->id,
            'lab_id' => $lab->id,
            'description' => 'Crown',
            'status' => LabWorkStatus::AT_LAB,
        ]);
        $xray = XrayAttachment::factory()->create([
            'patient_id' => $patient->id,
            'uploaded_by' => $doctor->id,
            'file_url' => 'xrays/'.$this->clinicB->id.'/patient/scan.png',
        ]);
        $stock = InventoryItem::factory()->withQuantity('5.00')->create(['name' => 'Gloves']);
        $expense = Expense::query()->create([
            'category' => ExpenseCategory::OTHER,
            'title' => 'Supplies',
            'amount' => 25,
            'method' => PaymentMethod::CASH,
            'created_by' => $owner->id,
        ]);
        $cashMovement = CashMovement::query()->create([
            'type' => CashMovementType::CASH_IN,
            'amount' => 40,
            'created_by' => $owner->id,
        ]);
        $handover = CashHandover::query()->create([
            'business_date' => now()->toDateString(),
            'handed_by' => $owner->id,
            'handed_at' => now(),
            'expected_cash' => 40,
            'handed_cash' => 40,
        ]);
        $entry = WaitlistEntry::factory()->create([
            'patient_id' => $patient->id,
            'created_by' => $owner->id,
            'status' => WaitlistStatus::WAITING,
        ]);
        $medicine = Medicine::factory()->create(['name' => 'B Amoxicillin']);
        $reschedule = RescheduleRequest::query()->create([
            'appointment_id' => $appointment->id,
            'doctor_id' => $doctor->id,
            'starts_at' => now()->addDays(3),
            'ends_at' => now()->addDays(3)->addMinutes(30),
            'status' => 'pending',
            'expires_at' => now()->addDay(),
            'requested_at' => now(),
        ]);
        $message = WhatsappMessage::query()->create([
            'tenant_id' => $this->clinicB->id,
            'appointment_id' => $appointment->id,
            'type' => WhatsappMessage::CONFIRMATION,
            'idempotency_key' => 'cross-clinic-b',
            'phone_e164' => '+201012345678',
            'body' => 'clinic B',
            'status' => 'failed',
        ]);

        app(CurrentTenant::class)->clear();

        return [
            'appointment' => $appointment->id,
            'cashMovement' => $cashMovement->id,
            'entry' => $entry->id,
            'expense' => $expense->id,
            'handover' => $handover->id,
            'inventoryItem' => $stock->id,
            'invoice' => $invoice->id,
            // {item} is an invoice item on every route that has it.
            'item' => $item->id,
            'lab' => $lab->id,
            'labWork' => $labWork->id,
            'labWorkType' => $labWorkType->id,
            'medicine' => $medicine->id,
            'message' => $message->id,
            'patient' => $patient->id,
            'patientTreatment' => $treatment->id,
            'payment' => $payment->id,
            'prescription' => $prescription->id,
            'refund' => $refund->id,
            'rescheduleRequest' => $reschedule->id,
            'toothNote' => $note->id,
            'treatmentPlan' => $plan->id,
            'treatmentSession' => $session->id,
            'treatmentTemplate' => $template->id,
            'user' => $doctor->id,
            'xray' => $xray->id,
        ];
    }
}
