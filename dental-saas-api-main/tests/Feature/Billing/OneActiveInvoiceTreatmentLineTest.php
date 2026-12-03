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
use App\Models\TreatmentTemplate;
use Illuminate\Database\QueryException;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Str;
use RuntimeException;
use Tests\TestCase;

class OneActiveInvoiceTreatmentLineTest extends TestCase
{
    public function test_database_rejects_a_second_active_line_and_allows_a_new_one_after_void_or_soft_delete(): void
    {
        $user = $this->actingAsTenantUser(role: UserRole::OWNER);
        $patient = Patient::factory()->create();
        $invoice = Invoice::factory()->create(['patient_id' => $patient->id]);
        $treatment = $this->treatment($patient);

        $first = $this->line($invoice, $treatment);

        $this->assertRejected(function () use ($invoice, $treatment): void {
            $this->line($invoice, $treatment);
        });

        DB::table('invoice_items')->where('id', $first->id)->update([
            'voided_at' => now(),
            'void_reason' => 'retreat',
            'voided_by' => $user->id,
        ]);

        $afterVoid = $this->line($invoice, $treatment);
        $afterVoid->delete();
        $this->line($invoice, $treatment);

        $this->assertSame(
            1,
            InvoiceItem::query()->where('patient_treatment_id', $treatment->id)->whereNull('voided_at')->count()
        );

        $migration = require database_path('migrations/2026_10_27_120000_add_invoice_items_one_active_treatment_index.php');
        $migration->down();
        $this->assertNull(DB::selectOne("select 1 from pg_indexes where indexname = 'invoice_items_one_active_treatment_uidx'"));
        $migration->up();
        $this->assertNotNull(DB::selectOne("select 1 from pg_indexes where indexname = 'invoice_items_one_active_treatment_uidx'"));
    }

    public function test_two_tooth_lines_for_one_treatment_are_allowed_and_a_duplicate_main_line_is_rejected(): void
    {
        $this->actingAsTenantUser(role: UserRole::OWNER);
        $patient = Patient::factory()->create();
        $invoice = Invoice::factory()->create(['patient_id' => $patient->id]);
        $treatment = $this->treatment($patient);

        $this->toothLine($invoice, $treatment, '11');
        $this->toothLine($invoice, $treatment, '12');

        $this->assertSame(2, InvoiceItem::query()->where('patient_treatment_id', $treatment->id)->count());

        $this->line($invoice, $treatment);

        $this->assertRejected(function () use ($invoice, $treatment): void {
            $this->line($invoice, $treatment);
        });

        $this->assertSame(3, InvoiceItem::query()->where('patient_treatment_id', $treatment->id)->count());
    }

    public function test_store_returns_treatment_already_invoiced_until_the_old_line_is_voided(): void
    {
        $user = $this->actingAsTenantUser(role: UserRole::OWNER);
        $patient = Patient::factory()->create();
        $treatment = $this->treatment($patient);
        $billedOn = Invoice::factory()->create(['patient_id' => $patient->id, 'status' => InvoiceStatus::UNPAID]);
        $other = Invoice::factory()->create(['patient_id' => $patient->id, 'status' => InvoiceStatus::UNPAID]);
        $existing = $this->line($billedOn, $treatment);

        $this->postJson("/api/v1/invoices/{$other->id}/items", [
            'patient_treatment_id' => $treatment->id,
            'quantity' => 1,
        ])->assertStatus(422)
            ->assertJsonPath('errors.patient_treatment_id.0', 'treatment_already_invoiced');

        $this->assertSame(1, InvoiceItem::query()->where('patient_treatment_id', $treatment->id)->count());

        DB::table('invoice_items')->where('id', $existing->id)->update([
            'voided_at' => now(),
            'void_reason' => 'retreat',
            'voided_by' => $user->id,
        ]);

        $this->postJson("/api/v1/invoices/{$other->id}/items", [
            'patient_treatment_id' => $treatment->id,
            'quantity' => 1,
        ])->assertCreated();

        $this->assertSame(1, InvoiceItem::query()->where('patient_treatment_id', $treatment->id)->whereNull('voided_at')->count());
    }

    public function test_invoice_delete_rejects_active_items_and_succeeds_once_they_are_voided_or_removed(): void
    {
        $user = $this->actingAsTenantUser(role: UserRole::OWNER);

        $blocked = Invoice::factory()->create(['status' => InvoiceStatus::UNPAID]);
        InvoiceItem::factory()->create([
            'invoice_id' => $blocked->id,
            'description' => 'Active manual line',
            'price' => 40,
            'quantity' => 1,
        ]);

        $this->deleteJson("/api/v1/invoices/{$blocked->id}")
            ->assertStatus(422)
            ->assertJsonPath('errors.invoice.0', 'invoice_has_active_items');

        $freshBlocked = $blocked->fresh();
        $this->assertNotNull($freshBlocked);
        $this->assertSame(InvoiceStatus::UNPAID, $freshBlocked->status);
        $this->assertNull($freshBlocked->deleted_at);

        $voided = Invoice::factory()->create(['status' => InvoiceStatus::UNPAID]);
        $voidedLine = InvoiceItem::factory()->create([
            'invoice_id' => $voided->id,
            'description' => 'Voided manual line',
            'price' => 40,
            'quantity' => 1,
        ]);
        DB::table('invoice_items')->where('id', $voidedLine->id)->update([
            'voided_at' => now(),
            'void_reason' => 'removed',
            'voided_by' => $user->id,
        ]);

        $this->deleteJson("/api/v1/invoices/{$voided->id}")->assertOk();
        $this->assertSoftDeleted('invoices', ['id' => $voided->id]);

        $removed = Invoice::factory()->create(['status' => InvoiceStatus::UNPAID]);
        $removedLine = InvoiceItem::factory()->create([
            'invoice_id' => $removed->id,
            'description' => 'Removed manual line',
            'price' => 40,
            'quantity' => 1,
        ]);
        $removedLine->delete();

        $this->deleteJson("/api/v1/invoices/{$removed->id}")->assertOk();
        $this->assertSoftDeleted('invoices', ['id' => $removed->id]);
    }

    public function test_migration_fails_with_a_clear_message_when_duplicate_active_lines_exist(): void
    {
        $this->actingAsTenantUser(role: UserRole::OWNER);
        $patient = Patient::factory()->create();
        $invoice = Invoice::factory()->create(['patient_id' => $patient->id]);
        $treatment = $this->treatment($patient);

        DB::statement('DROP INDEX IF EXISTS invoice_items_one_active_treatment_uidx');
        $this->line($invoice, $treatment);
        $this->line($invoice, $treatment);

        $migration = require database_path('migrations/2026_10_27_120000_add_invoice_items_one_active_treatment_index.php');

        try {
            $migration->up();
            $this->fail('Expected the migration to fail while duplicate active lines exist.');
        } catch (RuntimeException $exception) {
            $this->assertStringContainsString('invoice_items_one_active_treatment_uidx', $exception->getMessage());
            $this->assertStringContainsString((string) $treatment->id, $exception->getMessage());
        }

        $this->assertNull(DB::selectOne("select 1 from pg_indexes where indexname = 'invoice_items_one_active_treatment_uidx'"));
        $this->assertSame(2, InvoiceItem::query()->where('patient_treatment_id', $treatment->id)->count());
    }

    private function treatment(Patient $patient): PatientTreatment
    {
        $template = TreatmentTemplate::query()->create([
            'name_ar' => 'علاج',
            'name_en' => 'Treatment '.Str::uuid(),
            'category' => 'medical',
            'scope' => TreatmentScope::FULL_MOUTH,
            'default_price' => 80,
            'estimated_duration_minutes' => 30,
            'is_active' => true,
        ]);

        return PatientTreatment::query()->create([
            'patient_id' => $patient->id,
            'treatment_template_id' => $template->id,
            'scope' => TreatmentScope::FULL_MOUTH,
            'agreed_price' => 80,
            'clinical_status' => PatientTreatmentStatus::PLANNED,
            'financial_status' => FinancialStatus::UNPAID,
            'consent_status' => ConsentStatus::NOT_REQUIRED,
            'treatment_type' => TreatmentType::ORIGINAL,
            'priority' => TreatmentPriority::MEDIUM,
        ]);
    }

    private function toothLine(Invoice $invoice, PatientTreatment $treatment, string $toothNumber): InvoiceItem
    {
        $tooth = PatientTreatmentTooth::query()->create([
            'patient_treatment_id' => $treatment->id,
            'tooth_number' => $toothNumber,
            'status' => TreatmentToothStatus::PLANNED,
            'price' => 40,
        ]);

        return InvoiceItem::factory()->create([
            'invoice_id' => $invoice->id,
            'patient_treatment_id' => $treatment->id,
            'patient_treatment_tooth_id' => $tooth->id,
            'description' => 'Tooth '.$toothNumber,
            'price' => 40,
            'quantity' => 1,
        ]);
    }

    private function line(Invoice $invoice, PatientTreatment $treatment): InvoiceItem
    {
        return InvoiceItem::factory()->create([
            'invoice_id' => $invoice->id,
            'patient_treatment_id' => $treatment->id,
            'description' => 'Treatment line',
            'price' => 80,
            'quantity' => 1,
        ]);
    }

    private function assertRejected(callable $callback): void
    {
        try {
            DB::transaction($callback);
            $this->fail('Expected invoice_items_one_active_treatment_uidx to reject the write.');
        } catch (QueryException $exception) {
            $this->assertSame('23505', $exception->errorInfo[0] ?? null, $exception->getMessage());
            $this->assertStringContainsString('invoice_items_one_active_treatment_uidx', $exception->getMessage());
        }
    }
}
