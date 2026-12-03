<?php

namespace Tests\Feature\Treatments;

use App\Enums\InvoiceStatus;
use App\Enums\RefundReasonCode;
use App\Enums\TreatmentPlanStatus;
use App\Enums\TreatmentScope;
use App\Enums\UserRole;
use App\Models\Invoice;
use App\Models\InvoiceItem;
use App\Models\Patient;
use App\Models\PatientTreatment;
use App\Models\TreatmentPlan;
use App\Models\TreatmentTemplate;
use App\Models\User;
use Laravel\Sanctum\Sanctum;
use Tests\TestCase;

class DeletePlannedTreatmentTest extends TestCase
{
    protected function setUp(): void
    {
        parent::setUp();

        $this->actingAsTenantUser(role: UserRole::OWNER);
    }

    public function test_all_planned_treatment_on_a_partial_invoice_is_deleted_when_settled_is_covered(): void
    {
        [$invoice, $first, $second] = $this->planInvoiceWithTwoTreatments();

        $this->postJson("/api/v1/invoices/{$invoice->id}/payments", [
            'amount' => 250,
            'method' => 'cash',
        ])->assertCreated();

        $invoice->refresh();
        $this->assertSame(InvoiceStatus::PARTIAL, $invoice->status);

        $this->deleteJson("/api/v1/patient-treatments/{$first->id}")->assertOk();

        $this->assertNull(PatientTreatment::query()->find($first->id));
        $this->assertNotNull(PatientTreatment::query()->find($second->id));
        $invoice->refresh();
        $this->assertFalse($invoice->trashed());
        $this->assertSame('250.00', (string) $invoice->total_amount);
        $this->assertSame(InvoiceStatus::PAID, $invoice->status);
    }

    public function test_delete_is_blocked_when_the_new_billable_total_is_below_settled(): void
    {
        [$invoice, $first] = $this->planInvoiceWithTwoTreatments();

        $this->postJson("/api/v1/invoices/{$invoice->id}/payments", [
            'amount' => 400,
            'method' => 'cash',
        ])->assertCreated();

        $this->deleteJson("/api/v1/patient-treatments/{$first->id}")
            ->assertUnprocessable()
            ->assertJsonPath('errors.treatment.0', 'treatment_total_below_settled');

        $this->assertNotNull(PatientTreatment::query()->find($first->id));
        $invoice->refresh();
        $this->assertSame(InvoiceStatus::PARTIAL, $invoice->status);
        $this->assertSame('500.00', (string) $invoice->total_amount);
        $this->assertSame(2, $invoice->items()->count());
    }

    public function test_delete_is_blocked_on_paid_and_refunded_invoices(): void
    {
        $paid = $this->createToothTreatment(['16']);
        $paidInvoice = $this->invoiceFor($paid);
        $this->postJson("/api/v1/invoices/{$paidInvoice->id}/payments", [
            'amount' => 250,
            'method' => 'cash',
        ])->assertCreated();
        $this->assertSame(InvoiceStatus::PAID, $paidInvoice->fresh()->status);

        $this->deleteJson("/api/v1/patient-treatments/{$paid->id}")
            ->assertUnprocessable()
            ->assertJsonValidationErrors(['treatment']);

        $this->assertNotNull(PatientTreatment::query()->find($paid->id));

        $refunded = $this->createToothTreatment(['16']);
        $refundedInvoice = $this->invoiceFor($refunded);
        $this->postJson("/api/v1/invoices/{$refundedInvoice->id}/payments", [
            'amount' => 250,
            'method' => 'cash',
        ])->assertCreated();
        $this->postJson("/api/v1/invoices/{$refundedInvoice->id}/refunds", [
            'type' => 'full',
            'reason_code' => RefundReasonCode::DUPLICATE_PAYMENT->value,
        ])->assertCreated();
        $this->assertSame(InvoiceStatus::REFUNDED, $refundedInvoice->fresh()->status);

        $this->deleteJson("/api/v1/patient-treatments/{$refunded->id}")
            ->assertUnprocessable()
            ->assertJsonValidationErrors(['treatment']);

        $this->assertNotNull(PatientTreatment::query()->find($refunded->id));
    }

    public function test_in_progress_or_skipped_tooth_and_non_planned_whole_mouth_cannot_be_deleted(): void
    {
        $inProgress = $this->createToothTreatment(['16']);
        $this->patchJson("/api/v1/patient-treatments/{$inProgress->id}/teeth", [
            'teeth' => [['tooth_number' => '16', 'status' => 'in_progress']],
        ])->assertOk();
        $this->deleteJson("/api/v1/patient-treatments/{$inProgress->id}")
            ->assertUnprocessable()
            ->assertJsonValidationErrors(['treatment']);
        $this->assertNotNull(PatientTreatment::query()->find($inProgress->id));

        $skipped = $this->createToothTreatment(['16']);
        $this->patchJson("/api/v1/patient-treatments/{$skipped->id}/teeth", [
            'teeth' => [['tooth_number' => '16', 'status' => 'skipped']],
        ])->assertOk();
        $this->deleteJson("/api/v1/patient-treatments/{$skipped->id}")
            ->assertUnprocessable()
            ->assertJsonValidationErrors(['treatment']);
        $this->assertNotNull(PatientTreatment::query()->find($skipped->id));

        $template = $this->createTemplate(TreatmentScope::FULL_MOUTH);
        $patient = Patient::factory()->create();
        $wholeMouthId = $this->postJson('/api/v1/patient-treatments', [
            'patient_id' => $patient->id,
            'treatment_template_id' => $template->id,
            'tooth_numbers' => [],
        ])->assertCreated()->json('data.id');
        $this->patchJson("/api/v1/patient-treatments/{$wholeMouthId}/status", [
            'clinical_status' => 'in_progress',
        ])->assertOk();
        $this->deleteJson("/api/v1/patient-treatments/{$wholeMouthId}")
            ->assertUnprocessable()
            ->assertJsonValidationErrors(['treatment']);
        $this->assertNotNull(PatientTreatment::query()->find($wholeMouthId));
    }

    public function test_last_line_with_payments_keeps_the_invoice_at_zero_and_without_payments_cancels_it(): void
    {
        $kept = $this->createToothTreatment(['16']);
        $keptInvoice = $this->invoiceFor($kept);
        $this->postJson("/api/v1/invoices/{$keptInvoice->id}/payments", [
            'amount' => 100,
            'method' => 'cash',
        ])->assertCreated();
        $this->postJson("/api/v1/invoices/{$keptInvoice->id}/refunds", [
            'amount' => 100,
            'reason_code' => RefundReasonCode::DUPLICATE_PAYMENT->value,
        ])->assertCreated();

        $this->deleteJson("/api/v1/patient-treatments/{$kept->id}")->assertOk();

        $keptInvoice->refresh();
        $this->assertFalse($keptInvoice->trashed());
        $this->assertNotSame(InvoiceStatus::CANCELLED, $keptInvoice->status);
        $this->assertSame('0.00', (string) $keptInvoice->total_amount);
        $this->assertSame(0, $keptInvoice->items()->count());
        $this->assertTrue($keptInvoice->payments()->exists());

        $cancelled = $this->createToothTreatment(['16']);
        $cancelledInvoice = $this->invoiceFor($cancelled);
        $this->assertSame(InvoiceStatus::UNPAID, $cancelledInvoice->status);

        $this->deleteJson("/api/v1/patient-treatments/{$cancelled->id}")->assertOk();

        $this->assertSoftDeleted('invoices', ['id' => $cancelledInvoice->id]);
        $this->assertSame(InvoiceStatus::CANCELLED, Invoice::withTrashed()->findOrFail($cancelledInvoice->id)->status);
    }

    public function test_endpoint_deletes_planned_treatments_skips_the_rest_and_keeps_the_invoice(): void
    {
        [$invoice, $planned, $other] = $this->planInvoiceWithTwoTreatments();
        $this->patchJson("/api/v1/patient-treatments/{$other->id}/teeth", [
            'teeth' => [['tooth_number' => '26', 'status' => 'in_progress']],
        ])->assertOk();

        $this->postJson("/api/v1/invoices/{$invoice->id}/payments", [
            'amount' => 250,
            'method' => 'cash',
        ])->assertCreated();

        $response = $this->postJson("/api/v1/invoices/{$invoice->id}/delete-planned-treatments")
            ->assertOk();

        $this->assertSame([$planned->id], $response->json('data.deleted'));
        $this->assertSame($other->id, $response->json('data.skipped.0.patient_treatment_id'));
        $this->assertNotNull($response->json('data.invoice'));
        $this->assertNull(PatientTreatment::query()->find($planned->id));
        $this->assertNotNull(PatientTreatment::query()->find($other->id));
        $this->assertFalse($invoice->fresh()->trashed());
        $this->assertSame(1, $invoice->items()->count());
    }

    public function test_endpoint_rolls_back_a_rejected_treatment_and_forbids_receptionists(): void
    {
        [$invoice, $first] = $this->planInvoiceWithTwoTreatments();
        $this->postJson("/api/v1/invoices/{$invoice->id}/payments", [
            'amount' => 400,
            'method' => 'cash',
        ])->assertCreated();

        $itemIds = InvoiceItem::query()
            ->where('patient_treatment_id', $first->id)
            ->pluck('id')
            ->all();

        $this->postJson("/api/v1/invoices/{$invoice->id}/delete-planned-treatments")
            ->assertOk()
            ->assertJsonPath('data.deleted', [])
            ->assertJsonPath('data.skipped.0.code', 'treatment_total_below_settled');

        $this->assertNotNull(PatientTreatment::query()->find($first->id));
        $this->assertSame($itemIds, InvoiceItem::query()->where('patient_treatment_id', $first->id)->pluck('id')->all());
        $this->assertSame(2, $invoice->items()->count());

        $receptionist = User::factory()->create(['role' => UserRole::RECEPTIONIST]);
        Sanctum::actingAs($receptionist);
        $this->postJson("/api/v1/invoices/{$invoice->id}/delete-planned-treatments")
            ->assertForbidden();
    }

    /**
     * @return array{0: Invoice, 1: PatientTreatment, 2: PatientTreatment}
     */
    private function planInvoiceWithTwoTreatments(): array
    {
        $patient = Patient::factory()->create();
        $plan = TreatmentPlan::query()->create([
            'patient_id' => $patient->id,
            'title' => 'Shared plan',
            'status' => TreatmentPlanStatus::ACTIVE,
        ]);
        $template = $this->createTemplate();

        $first = $this->storeTreatment($patient, $template, $plan, ['16']);
        $second = $this->storeTreatment($patient, $template, $plan, ['26']);
        $invoice = $this->invoiceFor($first);

        $this->assertSame((string) $invoice->id, (string) $this->invoiceFor($second)->id);
        $this->assertSame('500.00', (string) $invoice->fresh()->total_amount);

        return [$invoice, $first, $second];
    }

    /**
     * @param  list<string>  $toothNumbers
     */
    private function storeTreatment(
        Patient $patient,
        TreatmentTemplate $template,
        TreatmentPlan $plan,
        array $toothNumbers,
    ): PatientTreatment {
        $id = $this->postJson('/api/v1/patient-treatments', [
            'patient_id' => $patient->id,
            'treatment_template_id' => $template->id,
            'treatment_plan_id' => $plan->id,
            'tooth_numbers' => $toothNumbers,
        ])->assertCreated()->json('data.id');

        return PatientTreatment::query()->findOrFail($id);
    }

    /**
     * @param  list<string>  $toothNumbers
     */
    private function createToothTreatment(array $toothNumbers): PatientTreatment
    {
        $patient = Patient::factory()->create();
        $template = $this->createTemplate();

        $id = $this->postJson('/api/v1/patient-treatments', [
            'patient_id' => $patient->id,
            'treatment_template_id' => $template->id,
            'tooth_numbers' => $toothNumbers,
        ])->assertCreated()->json('data.id');

        return PatientTreatment::query()->findOrFail($id);
    }

    private function createTemplate(TreatmentScope $scope = TreatmentScope::TOOTH): TreatmentTemplate
    {
        $id = $this->postJson('/api/v1/treatment-templates', [
            'name_ar' => 'علاج '.uniqid(),
            'name_en' => 'Treatment '.uniqid(),
            'category' => 'medical',
            'scope' => $scope->value,
            'default_price' => 250,
            'estimated_duration_minutes' => 30,
        ])->assertCreated()->json('data.id');

        return TreatmentTemplate::query()->findOrFail($id);
    }

    private function invoiceFor(PatientTreatment $treatment): Invoice
    {
        return Invoice::query()->findOrFail($treatment->invoiceItems()->firstOrFail()->invoice_id);
    }
}
