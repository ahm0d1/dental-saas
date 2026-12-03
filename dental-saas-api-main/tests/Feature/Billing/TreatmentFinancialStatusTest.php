<?php

namespace Tests\Feature\Billing;

use App\Enums\ConsentStatus;
use App\Enums\FinancialStatus;
use App\Enums\InvoiceStatus;
use App\Enums\PatientTreatmentStatus;
use App\Enums\TreatmentPriority;
use App\Enums\TreatmentScope;
use App\Enums\TreatmentType;
use App\Enums\UserRole;
use App\Models\Invoice;
use App\Models\InvoiceItem;
use App\Models\Patient;
use App\Models\PatientTreatment;
use App\Models\Payment;
use App\Models\TreatmentTemplate;
use App\Services\InvoiceService;
use Tests\TestCase;

class TreatmentFinancialStatusTest extends TestCase
{
    public function test_voided_line_is_not_counted_as_billed_for_the_treatment(): void
    {
        $owner = $this->actingAsTenantUser(role: UserRole::OWNER);
        $treatment = $this->treatment(1000);

        $voidedInvoice = Invoice::factory()->create([
            'patient_id' => $treatment->patient_id,
            'total_amount' => 0,
            'status' => InvoiceStatus::UNPAID,
        ]);
        InvoiceItem::factory()->create([
            'invoice_id' => $voidedInvoice->id,
            'patient_treatment_id' => $treatment->id,
            'price' => 1000,
            'quantity' => 1,
            'voided_at' => now(),
            'void_reason' => 'Billed on the wrong invoice',
            'voided_by' => $owner->id,
        ]);

        $paidInvoice = Invoice::factory()->create([
            'patient_id' => $treatment->patient_id,
            'total_amount' => 1000,
            'status' => InvoiceStatus::PAID,
        ]);
        InvoiceItem::factory()->create([
            'invoice_id' => $paidInvoice->id,
            'patient_treatment_id' => $treatment->id,
            'price' => 1000,
            'quantity' => 1,
        ]);
        Payment::factory()->create(['invoice_id' => $paidInvoice->id, 'amount' => 1000]);

        app(InvoiceService::class)->recomputeFinancialStatus($treatment);

        $this->assertSame(FinancialStatus::PAID, $treatment->fresh()->financial_status);
    }

    private function treatment(int $price): PatientTreatment
    {
        $template = TreatmentTemplate::query()->create([
            'name_ar' => 'تنظيف',
            'name_en' => 'Cleaning',
            'category' => 'medical',
            'scope' => TreatmentScope::FULL_MOUTH,
            'default_price' => $price,
            'estimated_duration_minutes' => 30,
            'is_active' => true,
        ]);

        return PatientTreatment::query()->create([
            'patient_id' => Patient::factory()->create()->id,
            'treatment_template_id' => $template->id,
            'scope' => TreatmentScope::FULL_MOUTH,
            'agreed_price' => $price,
            'clinical_status' => PatientTreatmentStatus::COMPLETED,
            'financial_status' => FinancialStatus::UNPAID,
            'consent_status' => ConsentStatus::NOT_REQUIRED,
            'treatment_type' => TreatmentType::ORIGINAL,
            'priority' => TreatmentPriority::MEDIUM,
        ]);
    }
}
