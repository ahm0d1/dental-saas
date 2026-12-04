<?php

namespace Tests\Feature\Billing;

use App\Enums\AppointmentStatus;
use App\Enums\ConsentStatus;
use App\Enums\FinancialStatus;
use App\Enums\InvoiceStatus;
use App\Enums\PatientTreatmentStatus;
use App\Enums\TreatmentPriority;
use App\Enums\TreatmentScope;
use App\Enums\TreatmentToothStatus;
use App\Enums\TreatmentType;
use App\Enums\UserRole;
use App\Models\Appointment;
use App\Models\Invoice;
use App\Models\InvoiceItem;
use App\Models\Patient;
use App\Models\PatientTreatment;
use App\Models\PatientTreatmentTooth;
use App\Models\Payment;
use App\Models\TreatmentTemplate;
use App\Models\User;
use App\Services\InvoiceService;
use Illuminate\Database\Events\QueryExecuted;
use Illuminate\Support\Facades\DB;
use Tests\TestCase;

/**
 * Billing writes lock the invoice first, then its lines, then treatment rows
 * (the order payments already use), and decide on the line as it is under the
 * lock. A second request is simulated by changing the row when the invoice
 * lock is taken.
 */
class BillingLockOrderTest extends TestCase
{
    public function test_a_line_voided_by_another_request_is_not_voided_again(): void
    {
        $owner = $this->actingAsTenantUser(role: UserRole::OWNER);
        [, $item] = $this->invoiceWithToothLine(TreatmentToothStatus::DONE, pay: true);
        $other = User::factory()->create();

        $this->whenTheInvoiceIsLocked(fn () => DB::table('invoice_items')->where('id', $item->id)->update([
            'voided_at' => now(),
            'void_reason' => 'first request',
            'voided_by' => $other->id,
        ]));

        // Refused on the line as it is under the lock (the simulated first void runs
        // in this request's transaction, so the refusal rolls it back too).
        $this->actingAs($owner)
            ->postJson("/api/v1/invoice-items/{$item->id}/void", ['reason' => 'second request'])
            ->assertUnprocessable();

        $this->assertNull($item->fresh()->voided_at);
    }

    public function test_a_line_voided_by_another_request_cannot_be_edited(): void
    {
        $this->actingAsTenantUser(role: UserRole::OWNER);
        $invoice = Invoice::factory()->create(['status' => InvoiceStatus::UNPAID, 'total_amount' => 150]);
        InvoiceItem::factory()->create(['invoice_id' => $invoice->id, 'price' => 100, 'quantity' => 1]);
        $item = InvoiceItem::factory()->create(['invoice_id' => $invoice->id, 'price' => 50, 'quantity' => 1]);

        $voider = User::factory()->create();
        $this->whenTheInvoiceIsLocked(fn () => DB::table('invoice_items')->where('id', $item->id)->update([
            'voided_at' => now(),
            'void_reason' => 'voided meanwhile',
            'voided_by' => $voider->id,
        ]));

        $this->putJson("/api/v1/invoices/{$invoice->id}/items/{$item->id}", ['price' => 70])
            ->assertUnprocessable()
            ->assertJsonValidationErrors('item');

        $this->assertSame('50.00', (string) $item->fresh()->price);
    }

    public function test_a_line_deleted_by_another_request_is_not_deleted_again(): void
    {
        $this->actingAsTenantUser(role: UserRole::OWNER);
        $invoice = Invoice::factory()->create(['status' => InvoiceStatus::UNPAID, 'total_amount' => 150]);
        InvoiceItem::factory()->create(['invoice_id' => $invoice->id, 'price' => 100, 'quantity' => 1]);
        $item = InvoiceItem::factory()->create(['invoice_id' => $invoice->id, 'price' => 50, 'quantity' => 1]);

        $this->whenTheInvoiceIsLocked(fn () => DB::table('invoice_items')->where('id', $item->id)->update([
            'deleted_at' => now(),
        ]));

        $this->deleteJson("/api/v1/invoices/{$invoice->id}/items/{$item->id}")->assertNotFound();
    }

    public function test_cancelling_an_appointment_locks_the_visit_invoice_before_its_line(): void
    {
        $this->actingAsTenantUser(role: UserRole::RECEPTIONIST);
        $appointment = Appointment::factory()->create([
            'patient_id' => Patient::factory()->create()->id,
            'doctor_id' => User::factory()->doctor()->create()->id,
            'status' => AppointmentStatus::CHECKED_IN,
            'checked_in_at' => now(),
        ]);
        $invoice = Invoice::factory()->create([
            'patient_id' => $appointment->patient_id,
            'appointment_id' => $appointment->id,
            'status' => InvoiceStatus::UNPAID,
            'total_amount' => 100,
        ]);
        InvoiceItem::factory()->create([
            'invoice_id' => $invoice->id,
            'appointment_id' => $appointment->id,
            'price' => 100,
            'quantity' => 1,
        ]);

        $queries = $this->recordQueries();
        $this->patchJson("/api/v1/appointments/{$appointment->id}/status", ['status' => 'cancelled'])->assertOk();

        $this->assertLockedBefore($queries(), '"invoices"', '"invoice_items"');
    }

    public function test_a_treatment_price_edit_locks_its_invoices_before_the_treatment(): void
    {
        $this->actingAsTenantUser(role: UserRole::OWNER);
        [, $item] = $this->invoiceWithToothLine(TreatmentToothStatus::PLANNED);

        $queries = $this->recordQueries();
        $this->putJson("/api/v1/patient-treatments/{$item->patient_treatment_id}", ['agreed_price' => 120])
            ->assertOk();

        $this->assertLockedBefore($queries(), '"invoices"', '"patient_treatments"');
        $this->assertSame('120.00', (string) $item->fresh()->price);
    }

    public function test_invoices_are_locked_in_one_fixed_order(): void
    {
        $this->assertSame(
            ['0a', '1b', 'fc'],
            InvoiceService::lockOrder(['fc', '0a', null, '1b', 'fc', '']),
        );
    }

    /**
     * Runs $change once, right before the first invoice row lock: the moment
     * another request could have committed its own change.
     */
    private function whenTheInvoiceIsLocked(callable $change): void
    {
        $fired = false;
        DB::connection()->beforeExecuting(function (string $sql) use (&$fired, $change): void {
            $sql = strtolower($sql);
            if ($fired || ! str_contains($sql, 'from "invoices"') || ! str_contains($sql, 'for update')) {
                return;
            }
            $fired = true;
            $change();
        });
    }

    /**
     * @return callable(): list<string>
     */
    private function recordQueries(): callable
    {
        $sql = [];
        DB::listen(function (QueryExecuted $query) use (&$sql): void {
            $sql[] = strtolower($query->sql);
        });

        return function () use (&$sql): array {
            return $sql;
        };
    }

    /**
     * @param  list<string>  $queries
     */
    private function assertLockedBefore(array $queries, string $firstTable, string $secondTable): void
    {
        $first = null;
        $second = null;
        foreach ($queries as $index => $sql) {
            if (! str_contains($sql, 'for update')) {
                continue;
            }
            if ($first === null && str_contains($sql, 'from '.$firstTable)) {
                $first = $index;
            }
            if ($second === null && str_contains($sql, 'from '.$secondTable)) {
                $second = $index;
            }
        }

        $this->assertNotNull($first, "{$firstTable} was not locked.");
        $this->assertNotNull($second, "{$secondTable} was not locked.");
        $this->assertLessThan($second, $first, "{$secondTable} was locked before {$firstTable}.");
    }

    /**
     * @return array{0: Invoice, 1: InvoiceItem}
     */
    private function invoiceWithToothLine(TreatmentToothStatus $toothStatus, bool $pay = false): array
    {
        $patient = Patient::factory()->create();
        $template = TreatmentTemplate::query()->create([
            'name_ar' => 'علاج',
            'name_en' => 'Treatment',
            'category' => 'medical',
            'scope' => TreatmentScope::TOOTH,
            'default_price' => 100,
            'estimated_duration_minutes' => 30,
            'is_active' => true,
        ]);
        $treatment = PatientTreatment::query()->create([
            'patient_id' => $patient->id,
            'treatment_template_id' => $template->id,
            'scope' => TreatmentScope::TOOTH,
            'agreed_price' => 80,
            'clinical_status' => PatientTreatmentStatus::IN_PROGRESS,
            'financial_status' => FinancialStatus::UNPAID,
            'consent_status' => ConsentStatus::NOT_REQUIRED,
            'treatment_type' => TreatmentType::ORIGINAL,
            'priority' => TreatmentPriority::MEDIUM,
        ]);
        $tooth = PatientTreatmentTooth::query()->create([
            'patient_treatment_id' => $treatment->id,
            'tooth_number' => '11',
            'status' => $toothStatus,
            'price' => 80,
        ]);
        $invoice = Invoice::factory()->create([
            'patient_id' => $patient->id,
            'total_amount' => 80,
            'status' => InvoiceStatus::UNPAID,
        ]);
        $item = InvoiceItem::factory()->create([
            'invoice_id' => $invoice->id,
            'patient_treatment_id' => $treatment->id,
            'patient_treatment_tooth_id' => $tooth->id,
            'price' => 80,
            'quantity' => 1,
        ]);

        if ($pay) {
            Payment::factory()->create(['invoice_id' => $invoice->id, 'amount' => 80]);
            $invoice->update(['status' => InvoiceStatus::PAID]);
        }

        return [$invoice, $item];
    }
}
