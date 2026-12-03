<?php

namespace Tests\Feature\Treatments;

use App\Enums\InvoiceStatus;
use App\Enums\PatientTreatmentStatus;
use App\Enums\TreatmentScope;
use App\Enums\TreatmentToothStatus;
use App\Enums\UserRole;
use App\Models\Invoice;
use App\Models\InvoiceItem;
use App\Models\Patient;
use App\Models\PatientTreatment;
use App\Models\TreatmentTemplate;
use Illuminate\Support\Carbon;
use Tests\TestCase;

class PaidInvoiceTreatmentSyncTest extends TestCase
{
    private const PAID_PRICING_LOCKED = 'paid_invoice_pricing_locked';

    private const PAID_SKIP_REQUIRES_REFUND = 'paid_skip_requires_refund';

    protected function setUp(): void
    {
        parent::setUp();

        $this->actingAsTenantUser(role: UserRole::OWNER);
    }

    public function test_paid_invoice_allows_tooth_status_changes_without_touching_the_invoice(): void
    {
        $treatment = $this->createToothTreatment(['16']);
        $invoice = $this->payInFull($treatment);
        $item = $this->treatmentItem($treatment);
        $this->freezeBillingRows($invoice);

        $invoiceStamp = $invoice->fresh()->updated_at?->getTimestamp();
        $itemStamp = $item->fresh()->updated_at?->getTimestamp();
        $total = (string) $invoice->fresh()->total_amount;
        $price = (string) $item->fresh()->price;

        $this->patchJson("/api/v1/patient-treatments/{$treatment->id}/teeth", [
            'teeth' => [['tooth_number' => '16', 'status' => 'in_progress']],
        ])->assertOk();

        $treatment->refresh();
        $this->assertSame(PatientTreatmentStatus::IN_PROGRESS, $treatment->clinical_status);
        $this->assertSame(
            TreatmentToothStatus::IN_PROGRESS,
            $treatment->teeth()->where('tooth_number', '16')->firstOrFail()->status
        );

        $this->patchJson("/api/v1/patient-treatments/{$treatment->id}/teeth", [
            'teeth' => [['tooth_number' => '16', 'status' => 'done']],
        ])->assertOk();

        $treatment->refresh();
        $this->assertSame(PatientTreatmentStatus::COMPLETED, $treatment->clinical_status);
        $this->assertSame(
            TreatmentToothStatus::DONE,
            $treatment->teeth()->where('tooth_number', '16')->firstOrFail()->status
        );

        $invoice->refresh();
        $item->refresh();
        $this->assertSame(InvoiceStatus::PAID, $invoice->status);
        $this->assertSame($total, (string) $invoice->total_amount);
        $this->assertSame($price, (string) $item->price);
        $this->assertSame(1, (int) $item->quantity);
        $this->assertSame($invoiceStamp, $invoice->updated_at?->getTimestamp());
        $this->assertSame($itemStamp, $item->updated_at?->getTimestamp());
        $this->assertSame(1, $invoice->items()->count());
    }

    public function test_paid_invoice_skip_returns_the_refund_code(): void
    {
        $treatment = $this->createToothTreatment(['16']);
        $invoice = $this->payInFull($treatment);

        $this->patchJson("/api/v1/patient-treatments/{$treatment->id}/teeth", [
            'teeth' => [['tooth_number' => '16', 'status' => 'in_progress']],
        ])->assertOk();

        $this->patchJson("/api/v1/patient-treatments/{$treatment->id}/teeth", [
            'teeth' => [['tooth_number' => '16', 'status' => 'skipped']],
        ])->assertUnprocessable()
            ->assertJsonValidationErrors(['invoice'])
            ->assertJsonPath('errors.invoice.0', self::PAID_SKIP_REQUIRES_REFUND);

        $this->assertSame(
            TreatmentToothStatus::IN_PROGRESS,
            $treatment->teeth()->where('tooth_number', '16')->firstOrFail()->status
        );
        $invoice->refresh();
        $this->assertSame(InvoiceStatus::PAID, $invoice->status);
        $this->assertSame('250.00', (string) $invoice->total_amount);
        $this->assertSame('250.00', (string) $this->treatmentItem($treatment)->price);
    }

    public function test_paid_invoice_upward_reprice_returns_the_locked_code(): void
    {
        $treatment = $this->createToothTreatment(['16']);
        $invoice = $this->payInFull($treatment);
        $item = $this->treatmentItem($treatment);
        $this->freezeBillingRows($invoice);
        $invoiceStamp = $invoice->fresh()->updated_at?->getTimestamp();

        $this->patchJson("/api/v1/patient-treatments/{$treatment->id}/teeth", [
            'teeth' => [['tooth_number' => '16', 'price' => 400]],
        ])->assertUnprocessable()
            ->assertJsonValidationErrors(['invoice'])
            ->assertJsonPath('errors.invoice.0', self::PAID_PRICING_LOCKED);

        $this->assertSame('250.00', (string) $treatment->teeth()->where('tooth_number', '16')->value('price'));
        $invoice->refresh();
        $item->refresh();
        $this->assertSame(InvoiceStatus::PAID, $invoice->status);
        $this->assertSame('250.00', (string) $invoice->total_amount);
        $this->assertSame('250.00', (string) $item->price);
        $this->assertSame($invoiceStamp, $invoice->updated_at?->getTimestamp());
    }

    public function test_paid_invoice_downward_reprice_returns_the_locked_code(): void
    {
        $treatment = $this->createToothTreatment(['16']);
        $invoice = $this->payInFull($treatment);
        $item = $this->treatmentItem($treatment);
        $this->freezeBillingRows($invoice);

        $this->patchJson("/api/v1/patient-treatments/{$treatment->id}/teeth", [
            'teeth' => [['tooth_number' => '16', 'price' => 100]],
        ])->assertUnprocessable()
            ->assertJsonValidationErrors(['invoice'])
            ->assertJsonPath('errors.invoice.0', self::PAID_PRICING_LOCKED);

        $this->assertSame('250.00', (string) $treatment->teeth()->where('tooth_number', '16')->value('price'));
        $invoice->refresh();
        $item->refresh();
        $this->assertSame(InvoiceStatus::PAID, $invoice->status);
        $this->assertSame('250.00', (string) $invoice->total_amount);
        $this->assertSame('250.00', (string) $item->price);
    }

    public function test_paid_invoice_rejects_adding_or_removing_a_tooth_number(): void
    {
        $adding = $this->createToothTreatment(['16']);
        $addingInvoice = $this->payInFull($adding);
        $this->freezeBillingRows($addingInvoice);

        $this->putJson("/api/v1/patient-treatments/{$adding->id}", [
            'tooth_numbers' => ['16', '26'],
        ])->assertUnprocessable()
            ->assertJsonValidationErrors(['invoice'])
            ->assertJsonPath('errors.invoice.0', self::PAID_PRICING_LOCKED);

        $this->assertSame(['16'], $adding->teeth()->orderBy('tooth_number')->pluck('tooth_number')->all());
        $addingInvoice->refresh();
        $this->assertSame(InvoiceStatus::PAID, $addingInvoice->status);
        $this->assertSame('250.00', (string) $addingInvoice->total_amount);
        $this->assertSame('250.00', (string) $adding->invoiceItems()->firstOrFail()->price);

        $removing = $this->createToothTreatment(['16', '26']);
        $removingInvoice = $this->payInFull($removing);
        $this->freezeBillingRows($removingInvoice);

        $this->putJson("/api/v1/patient-treatments/{$removing->id}", [
            'tooth_numbers' => ['16'],
        ])->assertUnprocessable()
            ->assertJsonValidationErrors(['invoice'])
            ->assertJsonPath('errors.invoice.0', self::PAID_SKIP_REQUIRES_REFUND);

        $this->assertEqualsCanonicalizing(
            ['16', '26'],
            $removing->teeth()->pluck('tooth_number')->all()
        );
        $removingInvoice->refresh();
        $this->assertSame(InvoiceStatus::PAID, $removingInvoice->status);
        $this->assertSame('500.00', (string) $removingInvoice->total_amount);
        $this->assertSame('500.00', (string) $removing->invoiceItems()->firstOrFail()->price);
    }

    public function test_unpaid_and_partial_invoices_keep_the_previous_sync_behavior(): void
    {
        $unpaid = $this->createToothTreatment(['16']);
        $unpaidInvoice = $this->invoiceFor($unpaid);
        $this->assertSame(InvoiceStatus::UNPAID, $unpaidInvoice->status);
        $this->freezeBillingRows($unpaidInvoice);
        $unpaidStamp = $unpaidInvoice->fresh()->updated_at?->getTimestamp();

        $this->patchJson("/api/v1/patient-treatments/{$unpaid->id}/teeth", [
            'teeth' => [['tooth_number' => '16', 'status' => 'in_progress']],
        ])->assertOk();

        $this->patchJson("/api/v1/patient-treatments/{$unpaid->id}/teeth", [
            'teeth' => [['tooth_number' => '16', 'status' => 'done']],
        ])->assertOk();

        $unpaidInvoice->refresh();
        $unpaidItem = $this->treatmentItem($unpaid);
        $this->assertSame(InvoiceStatus::UNPAID, $unpaidInvoice->status);
        $this->assertSame('250.00', (string) $unpaidInvoice->total_amount);
        $this->assertSame('250.00', (string) $unpaidItem->price);
        $this->assertSame($unpaidStamp, $unpaidInvoice->updated_at?->getTimestamp());

        $repriced = $this->createToothTreatment(['16']);
        $this->patchJson("/api/v1/patient-treatments/{$repriced->id}/teeth", [
            'teeth' => [['tooth_number' => '16', 'price' => 400]],
        ])->assertOk();

        $repricedInvoice = $this->invoiceFor($repriced);
        $this->assertSame(InvoiceStatus::UNPAID, $repricedInvoice->status);
        $this->assertSame('400.00', (string) $repricedInvoice->total_amount);
        $this->assertSame('400.00', (string) $this->treatmentItem($repriced)->price);

        $partial = $this->createToothTreatment(['16']);
        $partialInvoice = $this->invoiceFor($partial);
        $this->postJson("/api/v1/invoices/{$partialInvoice->id}/payments", [
            'amount' => 100,
            'method' => 'cash',
        ])->assertCreated();
        $partialInvoice->refresh();
        $this->assertSame(InvoiceStatus::PARTIAL, $partialInvoice->status);

        $this->patchJson("/api/v1/patient-treatments/{$partial->id}/teeth", [
            'teeth' => [['tooth_number' => '16', 'price' => 400]],
        ])->assertOk();

        $partialInvoice->refresh();
        $this->assertSame(InvoiceStatus::PARTIAL, $partialInvoice->status);
        $this->assertSame('400.00', (string) $partialInvoice->total_amount);
        $this->assertSame('400.00', (string) $this->treatmentItem($partial)->price);

        $belowPayments = $this->createToothTreatment(['16']);
        $belowInvoice = $this->invoiceFor($belowPayments);
        $this->postJson("/api/v1/invoices/{$belowInvoice->id}/payments", [
            'amount' => 200,
            'method' => 'cash',
        ])->assertCreated();

        $this->patchJson("/api/v1/patient-treatments/{$belowPayments->id}/teeth", [
            'teeth' => [['tooth_number' => '16', 'price' => 100]],
        ])->assertUnprocessable()
            ->assertJsonValidationErrors(['invoice'])
            ->assertJsonPath(
                'errors.invoice.0',
                'Updated treatment total would be less than payments already applied to this invoice.'
            );

        $this->assertSame('250.00', (string) $belowPayments->teeth()->where('tooth_number', '16')->value('price'));
        $belowInvoice->refresh();
        $this->assertSame(InvoiceStatus::PARTIAL, $belowInvoice->status);
        $this->assertSame('250.00', (string) $belowInvoice->total_amount);
    }

    public function test_treatment_resource_returns_invoice_status_and_null_without_an_active_item(): void
    {
        $treatment = $this->createToothTreatment(['16']);

        $this->getJson("/api/v1/patient-treatments/{$treatment->id}")
            ->assertOk()
            ->assertJsonPath('data.invoice_status', InvoiceStatus::UNPAID->value);

        $this->treatmentItem($treatment)->update([
            'voided_at' => now(),
            'void_reason' => 'replaced',
            'voided_by' => auth()->id(),
        ]);

        $this->getJson("/api/v1/patient-treatments/{$treatment->id}")
            ->assertOk()
            ->assertJsonPath('data.invoice_status', null);
    }

    /**
     * @param  list<string>  $toothNumbers
     */
    private function createToothTreatment(array $toothNumbers): PatientTreatment
    {
        $templateId = $this->postJson('/api/v1/treatment-templates', [
            'name_ar' => 'علاج '.uniqid(),
            'name_en' => 'Treatment '.uniqid(),
            'category' => 'medical',
            'scope' => TreatmentScope::TOOTH->value,
            'default_price' => 250,
            'estimated_duration_minutes' => 30,
        ])->assertCreated()->json('data.id');

        $template = TreatmentTemplate::query()->findOrFail($templateId);
        $patient = Patient::factory()->create();

        $id = $this->postJson('/api/v1/patient-treatments', [
            'patient_id' => $patient->id,
            'treatment_template_id' => $template->id,
            'tooth_numbers' => $toothNumbers,
        ])->assertCreated()->json('data.id');

        return PatientTreatment::query()->findOrFail($id);
    }

    private function invoiceFor(PatientTreatment $treatment): Invoice
    {
        $invoiceId = $this->treatmentItem($treatment)->invoice_id;

        return Invoice::query()->findOrFail($invoiceId);
    }

    private function treatmentItem(PatientTreatment $treatment): InvoiceItem
    {
        return $treatment->invoiceItems()->firstOrFail();
    }

    private function payInFull(PatientTreatment $treatment): Invoice
    {
        $invoice = $this->invoiceFor($treatment);

        $this->postJson("/api/v1/invoices/{$invoice->id}/payments", [
            'amount' => (float) $invoice->total_amount,
            'method' => 'cash',
        ])->assertCreated();

        $invoice->refresh();
        $this->assertSame(InvoiceStatus::PAID, $invoice->status);

        return $invoice;
    }

    private function freezeBillingRows(Invoice $invoice): void
    {
        $past = Carbon::now()->subDay();

        Invoice::query()->whereKey($invoice->id)->update(['updated_at' => $past]);
        InvoiceItem::query()->where('invoice_id', $invoice->id)->update(['updated_at' => $past]);
    }
}
