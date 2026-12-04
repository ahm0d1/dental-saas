<?php

namespace Tests\Feature\Billing;

use App\Enums\ConsentStatus;
use App\Enums\FinancialStatus;
use App\Enums\InvoiceStatus;
use App\Enums\PatientTreatmentStatus;
use App\Enums\TreatmentPriority;
use App\Enums\TreatmentScope;
use App\Enums\TreatmentToothStatus;
use App\Enums\TreatmentType;
use App\Enums\UserRole;
use App\Models\Invoice;
use App\Models\InvoiceItem;
use App\Models\Patient;
use App\Models\PatientTreatment;
use App\Models\PatientTreatmentTooth;
use App\Models\Payment;
use App\Models\Refund;
use App\Models\TreatmentTemplate;
use PHPUnit\Framework\Attributes\DataProvider;
use Tests\TestCase;

class BillingSummaryAndFiltersTest extends TestCase
{
    public function test_the_patient_summary_adds_money_without_float_noise(): void
    {
        $this->actingAsTenantUser(role: UserRole::OWNER);
        $patient = Patient::factory()->create();
        $invoice = fn (string $total) => Invoice::factory()->create([
            'patient_id' => $patient->id,
            'total_amount' => $total,
            'status' => InvoiceStatus::PARTIAL,
        ]);

        $invoice('0.10');
        $invoice('0.20');
        $paid = $invoice('0.70');
        Payment::factory()->create(['invoice_id' => $paid->id, 'amount' => '0.30']);
        Refund::factory()->create(['invoice_id' => $paid->id, 'amount' => '0.10']);

        // In floats: 0.1 + 0.2 + 0.7 = 1.0000000000000002, 0.3 - 0.1 = 0.19999999999999998.
        $this->getJson("/api/v1/patients/{$patient->id}/invoices-summary")
            ->assertOk()
            ->assertJsonPath('data.total_billed', 1)
            ->assertJsonPath('data.total_paid', 0.3)
            ->assertJsonPath('data.total_refunded', 0.1)
            ->assertJsonPath('data.total_collected', 0.2)
            ->assertJsonPath('data.total_remaining', 0.8);
    }

    public function test_the_treatment_summary_bills_lines_without_float_noise(): void
    {
        $this->actingAsTenantUser(role: UserRole::OWNER);
        $patient = Patient::factory()->create();
        $template = TreatmentTemplate::query()->create([
            'name_ar' => 'علاج',
            'name_en' => 'Treatment',
            'category' => 'medical',
            'scope' => TreatmentScope::TOOTH,
            'default_price' => 1,
            'estimated_duration_minutes' => 30,
            'is_active' => true,
        ]);
        $treatment = PatientTreatment::query()->create([
            'patient_id' => $patient->id,
            'treatment_template_id' => $template->id,
            'scope' => TreatmentScope::TOOTH,
            'agreed_price' => '0.10',
            'clinical_status' => PatientTreatmentStatus::IN_PROGRESS,
            'financial_status' => FinancialStatus::UNPAID,
            'consent_status' => ConsentStatus::NOT_REQUIRED,
            'treatment_type' => TreatmentType::ORIGINAL,
            'priority' => TreatmentPriority::MEDIUM,
        ]);
        $invoice = Invoice::factory()->create([
            'patient_id' => $patient->id,
            'total_amount' => '0.30',
            'status' => InvoiceStatus::UNPAID,
        ]);
        foreach (['11' => '0.10', '12' => '0.20'] as $tooth => $price) {
            $toothRow = PatientTreatmentTooth::query()->create([
                'patient_treatment_id' => $treatment->id,
                'tooth_number' => (string) $tooth,
                'status' => TreatmentToothStatus::PLANNED,
                'price' => $price,
            ]);
            InvoiceItem::factory()->create([
                'invoice_id' => $invoice->id,
                'patient_treatment_id' => $treatment->id,
                'patient_treatment_tooth_id' => $toothRow->id,
                'price' => $price,
                'quantity' => 1,
            ]);
        }

        $this->getJson("/api/v1/patient-treatments/{$treatment->id}/invoice-summary")
            ->assertOk()
            ->assertJsonPath('data.total_billed', 0.3);
    }

    /**
     * @return array<string, array{0: string, 1: string, 2: string}>
     */
    public static function malformedFilters(): array
    {
        return [
            'invoices patient id' => ['/api/v1/invoices', 'patient_id=not-a-uuid', 'patient_id'],
            'invoices status' => ['/api/v1/invoices', 'status=overdue', 'status'],
            'invoices date from' => ['/api/v1/invoices', 'date_from=someday', 'date_from'],
            'invoices page size' => ['/api/v1/invoices', 'per_page=abc', 'per_page'],
            'refunds refunded by' => ['/api/v1/refunds', 'refunded_by=123', 'refunded_by'],
            'refunds patient id' => ['/api/v1/refunds', 'patient_id=abc', 'patient_id'],
            'refunds reason' => ['/api/v1/refunds', 'reason_code=because', 'reason_code'],
            'refunds date to' => ['/api/v1/refunds', 'date_to=31-31-2026', 'date_to'],
        ];
    }

    #[DataProvider('malformedFilters')]
    public function test_a_malformed_filter_is_a_validation_error_not_a_server_error(string $url, string $query, string $field): void
    {
        $this->actingAsTenantUser(role: UserRole::OWNER);

        $this->getJson($url.'?'.$query)
            ->assertUnprocessable()
            ->assertJsonValidationErrors($field);
    }

    public function test_the_filters_the_web_app_sends_still_work(): void
    {
        $this->actingAsTenantUser(role: UserRole::OWNER);
        $patient = Patient::factory()->create();
        $invoice = Invoice::factory()->create(['patient_id' => $patient->id, 'status' => InvoiceStatus::UNPAID]);
        $refund = Refund::factory()->create(['invoice_id' => $invoice->id]);

        $this->getJson('/api/v1/invoices?'.http_build_query([
            'page' => 1,
            'per_page' => 15,
            'status' => 'unpaid',
            'date_from' => now()->subDay()->toISOString(),
            'date_to' => now()->addDay()->toISOString(),
            'patient_id' => $patient->id,
            'search' => 'a',
        ]))->assertOk();

        $this->getJson('/api/v1/refunds?'.http_build_query([
            'page' => 1,
            'per_page' => 15,
            'search' => 'a',
            'reason_code' => 'duplicate_payment',
            'method' => 'cash',
            'refunded_by' => $refund->refunded_by,
            'date_from' => now()->subDay()->toDateString(),
            'date_to' => now()->addDay()->toDateString(),
            'patient_id' => $patient->id,
        ]))->assertOk();
    }
}
