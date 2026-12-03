<?php

namespace Tests\Feature\Billing;

use App\Enums\AppointmentStatus;
use App\Enums\TreatmentCategory;
use App\Enums\TreatmentScope;
use App\Enums\UserRole;
use App\Models\Appointment;
use App\Models\Invoice;
use App\Models\InvoiceItem;
use App\Models\Patient;
use App\Models\PatientTreatment;
use App\Models\TreatmentTemplate;
use App\Models\User;
use App\Services\InvoiceService;
use Tests\TestCase;

class SyncAndVisitGuardsTest extends TestCase
{
    private User $user;

    protected function setUp(): void
    {
        parent::setUp();

        $this->user = $this->actingAsTenantUser(role: UserRole::OWNER);
    }

    public function test_treatment_reprice_keeps_the_price_of_voided_lines(): void
    {
        $treatment = $this->createToothTreatment(['16']);
        $active = $treatment->invoiceItems()->firstOrFail();
        $invoice = Invoice::query()->findOrFail($active->invoice_id);

        $voided = InvoiceItem::factory()->create([
            'invoice_id' => $invoice->id,
            'patient_treatment_id' => $treatment->id,
            'description' => 'Old line',
            'price' => 90,
            'quantity' => 1,
            'voided_at' => now(),
            'void_reason' => 'Billed by mistake',
            'voided_by' => $this->user->id,
        ]);

        $this->patchJson("/api/v1/patient-treatments/{$treatment->id}/teeth", [
            'teeth' => [['tooth_number' => '16', 'price' => 400]],
        ])->assertOk();

        $this->assertSame('400.00', (string) $active->fresh()->price);
        $this->assertSame('90.00', (string) $voided->fresh()->price);
        $this->assertSame('400.00', (string) $invoice->fresh()->total_amount);
    }

    public function test_check_in_after_the_visit_line_was_voided_does_not_add_a_second_line(): void
    {
        $appointment = $this->visitAppointment();

        $this->patchJson("/api/v1/appointments/{$appointment->id}/status", [
            'status' => 'checked_in',
        ])->assertOk();

        $line = InvoiceItem::query()->where('appointment_id', $appointment->id)->firstOrFail();
        $line->update([
            'voided_at' => now(),
            'void_reason' => 'Visit fee waived',
            'voided_by' => $this->user->id,
        ]);

        app(InvoiceService::class)->createVisitFeeInvoiceAtCheckIn($appointment->fresh(), $this->user);

        $this->assertSame(1, InvoiceItem::query()->where('appointment_id', $appointment->id)->count());
        $this->assertSame(1, Invoice::query()->where('appointment_id', $appointment->id)->count());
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

        $id = $this->postJson('/api/v1/patient-treatments', [
            'patient_id' => Patient::factory()->create()->id,
            'treatment_template_id' => $templateId,
            'tooth_numbers' => $toothNumbers,
        ])->assertCreated()->json('data.id');

        return PatientTreatment::query()->findOrFail($id);
    }

    private function visitAppointment(): Appointment
    {
        $doctor = User::factory()->doctor()->create();
        $service = TreatmentTemplate::query()->create([
            'name_ar' => 'استشارة',
            'name_en' => 'Consultation',
            'category' => TreatmentCategory::VISIT,
            'scope' => TreatmentScope::FULL_MOUTH,
            'default_price' => 100,
            'estimated_duration_minutes' => 30,
            'is_active' => true,
        ]);

        return Appointment::factory()->create([
            'patient_id' => Patient::factory()->create()->id,
            'doctor_id' => $doctor->id,
            'created_by' => $doctor->id,
            'service_id' => $service->id,
            'fee' => 150,
            'status' => AppointmentStatus::SCHEDULED,
        ]);
    }
}
