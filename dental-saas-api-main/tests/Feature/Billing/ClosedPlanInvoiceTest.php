<?php

namespace Tests\Feature\Billing;

use App\Enums\InvoiceStatus;
use App\Enums\RefundReasonCode;
use App\Enums\TreatmentPlanStatus;
use App\Enums\TreatmentScope;
use App\Enums\UserRole;
use App\Models\Invoice;
use App\Models\Patient;
use App\Models\PatientTreatment;
use App\Models\TreatmentPlan;
use App\Models\TreatmentTemplate;
use Illuminate\Database\QueryException;
use Tests\TestCase;

class ClosedPlanInvoiceTest extends TestCase
{
    protected function setUp(): void
    {
        parent::setUp();

        $this->actingAsTenantUser(role: UserRole::OWNER);
    }

    public function test_new_treatment_after_a_full_refund_opens_a_new_plan_invoice(): void
    {
        [$patient, $plan, $template] = $this->planFixture();

        $first = $this->storeTreatment($patient, $template, $plan, ['16']);
        $closed = $this->invoiceFor($first);

        $this->postJson("/api/v1/invoices/{$closed->id}/payments", [
            'amount' => 250,
            'method' => 'cash',
        ])->assertCreated();
        $this->postJson("/api/v1/invoices/{$closed->id}/refunds", [
            'type' => 'full',
            'reason_code' => RefundReasonCode::DUPLICATE_PAYMENT->value,
        ])->assertCreated();
        $this->assertSame(InvoiceStatus::REFUNDED, $closed->fresh()->status);

        $second = $this->storeTreatment($patient, $template, $plan, ['26']);
        $open = $this->invoiceFor($second);

        $this->assertNotSame((string) $closed->id, (string) $open->id);
        $this->assertSame((string) $plan->id, (string) $open->treatment_plan_id);
        $this->assertSame(InvoiceStatus::UNPAID, $open->status);
        $this->assertSame('250.00', (string) $open->total_amount);

        $closed->refresh();
        $this->assertSame(InvoiceStatus::REFUNDED, $closed->status);
        $this->assertSame('250.00', (string) $closed->total_amount);
        $this->assertSame(1, $closed->items()->count());

        $third = $this->storeTreatment($patient, $template, $plan, ['36']);
        $this->assertSame((string) $open->id, (string) $this->invoiceFor($third)->id);
        $this->assertSame('500.00', (string) $open->fresh()->total_amount);
    }

    public function test_new_treatment_on_a_paid_plan_invoice_reuses_it(): void
    {
        [$patient, $plan, $template] = $this->planFixture();

        $first = $this->storeTreatment($patient, $template, $plan, ['16']);
        $invoice = $this->invoiceFor($first);

        $this->postJson("/api/v1/invoices/{$invoice->id}/payments", [
            'amount' => 250,
            'method' => 'cash',
        ])->assertCreated();
        $this->assertSame(InvoiceStatus::PAID, $invoice->fresh()->status);

        $second = $this->storeTreatment($patient, $template, $plan, ['26']);

        $this->assertSame((string) $invoice->id, (string) $this->invoiceFor($second)->id);
        $invoice->refresh();
        $this->assertSame('500.00', (string) $invoice->total_amount);
        $this->assertSame(InvoiceStatus::PARTIAL, $invoice->status);
    }

    public function test_plan_index_ignores_closed_invoices_and_still_blocks_two_open_ones(): void
    {
        [$patient, $plan] = $this->planFixture();

        Invoice::factory()->refunded()->create([
            'patient_id' => $patient->id,
            'treatment_plan_id' => $plan->id,
        ]);
        Invoice::factory()->create([
            'patient_id' => $patient->id,
            'treatment_plan_id' => $plan->id,
            'status' => InvoiceStatus::CANCELLED,
        ]);
        Invoice::factory()->create([
            'patient_id' => $patient->id,
            'treatment_plan_id' => $plan->id,
            'status' => InvoiceStatus::UNPAID,
        ]);

        $this->expectException(QueryException::class);

        Invoice::factory()->create([
            'patient_id' => $patient->id,
            'treatment_plan_id' => $plan->id,
            'status' => InvoiceStatus::PAID,
        ]);
    }

    /**
     * @return array{Patient, TreatmentPlan, TreatmentTemplate}
     */
    private function planFixture(): array
    {
        $patient = Patient::factory()->create();
        $plan = TreatmentPlan::query()->create([
            'patient_id' => $patient->id,
            'title' => 'Plan',
            'status' => TreatmentPlanStatus::ACTIVE,
        ]);

        $templateId = $this->postJson('/api/v1/treatment-templates', [
            'name_ar' => 'علاج '.uniqid(),
            'name_en' => 'Treatment '.uniqid(),
            'category' => 'medical',
            'scope' => TreatmentScope::TOOTH->value,
            'default_price' => 250,
            'estimated_duration_minutes' => 30,
        ])->assertCreated()->json('data.id');

        return [$patient, $plan, TreatmentTemplate::query()->findOrFail($templateId)];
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

    private function invoiceFor(PatientTreatment $treatment): Invoice
    {
        return Invoice::query()->findOrFail($treatment->invoiceItems()->firstOrFail()->invoice_id);
    }
}
