<?php

namespace Tests\Feature\Treatments;

use App\Enums\InvoiceStatus;
use App\Enums\TreatmentScope;
use App\Enums\TreatmentToothStatus;
use App\Enums\UserRole;
use App\Models\Invoice;
use App\Models\InvoiceItem;
use App\Models\Patient;
use App\Models\PatientTreatment;
use App\Models\PatientTreatmentTooth;
use App\Models\TreatmentTemplate;
use Illuminate\Support\Carbon;
use Tests\TestCase;

class SyncTeethTest extends TestCase
{
    protected function setUp(): void
    {
        parent::setUp();

        $this->actingAsTenantUser(role: UserRole::OWNER);
    }

    public function test_update_removes_only_planned_teeth_and_leaves_done_teeth_unchanged(): void
    {
        $treatment = $this->createToothTreatment(['16', '26', '36']);
        $this->patchJson("/api/v1/patient-treatments/{$treatment->id}/teeth", [
            'teeth' => [
                ['tooth_number' => '16', 'price' => 180],
                ['tooth_number' => '36', 'price' => 90],
            ],
        ])->assertOk();
        $this->patchJson("/api/v1/patient-treatments/{$treatment->id}/teeth", [
            'teeth' => [['tooth_number' => '16', 'status' => 'done']],
        ])->assertOk();

        $done = $this->tooth($treatment, '16');
        $kept = $this->tooth($treatment, '36');
        $removedId = $this->tooth($treatment, '26')->id;
        $doneSnapshot = $this->snapshot($done);
        $keptSnapshot = $this->snapshot($kept);

        $this->putJson("/api/v1/patient-treatments/{$treatment->id}", [
            'tooth_numbers' => ['16', '36'],
        ])->assertOk();

        $this->assertNull(PatientTreatmentTooth::query()->find($removedId));
        $this->assertSame($doneSnapshot, $this->snapshot($this->tooth($treatment, '16')));
        $this->assertSame($keptSnapshot, $this->snapshot($this->tooth($treatment, '36')));
        $this->assertSame(TreatmentToothStatus::DONE, $this->tooth($treatment, '16')->status);
        $this->assertSame('180.00', (string) $this->tooth($treatment, '16')->price);
        $this->assertSame('90.00', (string) $this->tooth($treatment, '36')->price);
        $this->assertSame('270.00', (string) $this->invoiceFor($treatment)->fresh()->total_amount);
    }

    public function test_removing_a_done_or_in_progress_tooth_is_rejected_and_writes_nothing(): void
    {
        $doneTreatment = $this->createToothTreatment(['16', '26']);
        $this->patchJson("/api/v1/patient-treatments/{$doneTreatment->id}/teeth", [
            'teeth' => [['tooth_number' => '16', 'price' => 180]],
        ])->assertOk();
        $this->patchJson("/api/v1/patient-treatments/{$doneTreatment->id}/teeth", [
            'teeth' => [['tooth_number' => '16', 'status' => 'done']],
        ])->assertOk();
        $this->assertRejectedWithoutWrites($doneTreatment, ['26']);

        $activeTreatment = $this->createToothTreatment(['16', '26']);
        $this->patchJson("/api/v1/patient-treatments/{$activeTreatment->id}/teeth", [
            'teeth' => [['tooth_number' => '16', 'status' => 'in_progress', 'price' => 140]],
        ])->assertOk();
        $this->assertRejectedWithoutWrites($activeTreatment, ['26']);
        $this->assertSame(TreatmentToothStatus::IN_PROGRESS, $this->tooth($activeTreatment, '16')->status);
        $this->assertSame('140.00', (string) $this->tooth($activeTreatment, '16')->price);
    }

    public function test_adding_a_tooth_keeps_existing_status_and_price_and_plans_the_new_tooth(): void
    {
        $treatment = $this->createToothTreatment(['16', '26']);
        $this->patchJson("/api/v1/patient-treatments/{$treatment->id}/teeth", [
            'teeth' => [['tooth_number' => '16', 'status' => 'in_progress', 'price' => 180]],
        ])->assertOk();

        $existing = $this->snapshot($this->tooth($treatment, '16'));
        $other = $this->snapshot($this->tooth($treatment, '26'));

        $this->putJson("/api/v1/patient-treatments/{$treatment->id}", [
            'tooth_numbers' => ['16', '26', '36'],
        ])->assertOk();

        $this->assertSame($existing, $this->snapshot($this->tooth($treatment, '16')));
        $this->assertSame($other, $this->snapshot($this->tooth($treatment, '26')));

        $added = $this->tooth($treatment, '36');
        $this->assertSame(TreatmentToothStatus::PLANNED, $added->status);
        $this->assertSame((string) $treatment->fresh()->agreed_price, (string) $added->price);
        $this->assertNull($added->completed_at);
        $this->assertSame('680.00', (string) $this->invoiceFor($treatment)->fresh()->total_amount);
    }

    public function test_the_same_tooth_set_does_not_change_teeth_or_the_invoice(): void
    {
        $treatment = $this->createToothTreatment(['16', '26']);
        $this->patchJson("/api/v1/patient-treatments/{$treatment->id}/teeth", [
            'teeth' => [['tooth_number' => '16', 'price' => 180]],
        ])->assertOk();
        $this->patchJson("/api/v1/patient-treatments/{$treatment->id}/teeth", [
            'teeth' => [['tooth_number' => '16', 'status' => 'done']],
        ])->assertOk();

        $invoice = $this->invoiceFor($treatment);
        $this->freezeBillingRows($invoice);
        $invoiceStamp = $invoice->fresh()->updated_at?->getTimestamp();
        $itemStamp = $this->treatmentItem($treatment)->fresh()->updated_at?->getTimestamp();
        $before = [
            '16' => $this->snapshot($this->tooth($treatment, '16')),
            '26' => $this->snapshot($this->tooth($treatment, '26')),
        ];

        $this->putJson("/api/v1/patient-treatments/{$treatment->id}", [
            'tooth_numbers' => ['26', '16'],
        ])->assertOk();

        $this->assertSame($before['16'], $this->snapshot($this->tooth($treatment, '16')));
        $this->assertSame($before['26'], $this->snapshot($this->tooth($treatment, '26')));
        $this->assertSame(2, $treatment->teeth()->count());
        $invoice->refresh();
        $this->assertSame('430.00', (string) $invoice->total_amount);
        $this->assertSame($invoiceStamp, $invoice->updated_at?->getTimestamp());
        $this->assertSame($itemStamp, $this->treatmentItem($treatment)->updated_at?->getTimestamp());
    }

    /**
     * @param  list<string>  $toothNumbers
     */
    private function assertRejectedWithoutWrites(PatientTreatment $treatment, array $toothNumbers): void
    {
        $invoice = $this->invoiceFor($treatment);
        $this->freezeBillingRows($invoice);
        $invoiceStamp = $invoice->fresh()->updated_at?->getTimestamp();
        $total = (string) $invoice->fresh()->total_amount;
        $item = $this->treatmentItem($treatment);
        $itemPrice = (string) $item->fresh()->price;
        $itemStamp = $item->fresh()->updated_at?->getTimestamp();
        $before = $treatment->teeth()->orderBy('tooth_number')->get()->map(fn (PatientTreatmentTooth $tooth) => $this->snapshot($tooth))->all();

        $this->putJson("/api/v1/patient-treatments/{$treatment->id}", [
            'tooth_numbers' => $toothNumbers,
        ])->assertUnprocessable()
            ->assertJsonValidationErrors(['tooth_numbers'])
            ->assertJsonPath('errors.tooth_numbers.0', 'tooth_not_removable');

        $after = $treatment->teeth()->orderBy('tooth_number')->get()->map(fn (PatientTreatmentTooth $tooth) => $this->snapshot($tooth))->all();
        $this->assertSame($before, $after);

        $invoice->refresh();
        $item->refresh();
        $this->assertSame(InvoiceStatus::UNPAID, $invoice->status);
        $this->assertSame($total, (string) $invoice->total_amount);
        $this->assertSame($itemPrice, (string) $item->price);
        $this->assertSame($invoiceStamp, $invoice->updated_at?->getTimestamp());
        $this->assertSame($itemStamp, $item->updated_at?->getTimestamp());
    }

    /**
     * @return array{id: string, status: string, price: string, completed_at: string|null, updated_at: string|null}
     */
    private function snapshot(PatientTreatmentTooth $tooth): array
    {
        return [
            'id' => (string) $tooth->id,
            'status' => $tooth->status->value,
            'price' => (string) $tooth->price,
            'completed_at' => $tooth->completed_at?->toISOString(),
            'updated_at' => $tooth->updated_at?->toISOString(),
        ];
    }

    private function tooth(PatientTreatment $treatment, string $number): PatientTreatmentTooth
    {
        return $treatment->teeth()->where('tooth_number', $number)->firstOrFail();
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
        return Invoice::query()->findOrFail($this->treatmentItem($treatment)->invoice_id);
    }

    private function treatmentItem(PatientTreatment $treatment): InvoiceItem
    {
        return $treatment->invoiceItems()->firstOrFail();
    }

    private function freezeBillingRows(Invoice $invoice): void
    {
        $past = Carbon::now()->subDay();

        Invoice::query()->whereKey($invoice->id)->update(['updated_at' => $past]);
        InvoiceItem::query()->where('invoice_id', $invoice->id)->update(['updated_at' => $past]);
    }
}
