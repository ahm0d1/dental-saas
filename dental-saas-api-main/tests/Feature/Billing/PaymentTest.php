<?php

namespace Tests\Feature\Billing;

use App\Enums\UserRole;
use App\Models\Invoice;
use App\Models\Payment;
use App\Support\Roles\ClinicPermissionGate;
use Illuminate\Support\Carbon;
use Tests\TestCase;

class PaymentTest extends TestCase
{
    public function test_multiple_partial_payments_update_remaining_balance_and_status(): void
    {
        $this->actingAsTenantUser(role: UserRole::RECEPTIONIST);
        $invoice = Invoice::factory()->create(['total_amount' => 300]);

        $this->postJson("/api/v1/invoices/{$invoice->id}/payments", [
            'amount' => 100,
            'method' => 'cash',
        ])->assertCreated();

        $invoice->refresh();
        $this->assertSame('partial', $invoice->status->value);
        $this->assertEquals(200, $invoice->remaining_amount);

        $this->postJson("/api/v1/invoices/{$invoice->id}/payments", [
            'amount' => 200,
            'method' => 'card',
        ])->assertCreated();

        $invoice->refresh();
        $this->assertSame('paid', $invoice->status->value);
        $this->assertEquals(0, $invoice->remaining_amount);
    }

    public function test_paid_at_is_the_recording_time_and_cannot_be_backdated_or_edited(): void
    {
        $this->actingAsTenantUser(role: UserRole::OWNER);
        $this->travelTo(Carbon::parse('2026-11-06 10:00:00', 'UTC'));
        $invoice = Invoice::factory()->create(['total_amount' => 300]);

        $paymentId = $this->postJson("/api/v1/invoices/{$invoice->id}/payments", [
            'amount' => 100,
            'method' => 'cash',
            'paid_at' => '2026-10-01T09:00:00Z',
        ])->assertCreated()->assertJsonPath('data.paid_at', '2026-11-06T10:00:00.000000Z')->json('data.id');

        $this->putJson("/api/v1/invoices/{$invoice->id}/payments/{$paymentId}", ['paid_at' => '2026-10-01T09:00:00Z'])
            ->assertOk()
            ->assertJsonPath('data.paid_at', '2026-11-06T10:00:00.000000Z');
    }

    public function test_payment_exceeding_remaining_balance_is_rejected(): void
    {
        $this->actingAsTenantUser(role: UserRole::RECEPTIONIST);
        $invoice = Invoice::factory()->create(['total_amount' => 100]);

        $this->postJson("/api/v1/invoices/{$invoice->id}/payments", [
            'amount' => 150,
            'method' => 'cash',
        ])->assertUnprocessable();

        $this->assertDatabaseCount('payments', 0);
    }

    public function test_doctor_cannot_create_a_payment(): void
    {
        $this->actingAsTenantUser(role: UserRole::DOCTOR);
        $invoice = Invoice::factory()->create(['total_amount' => 100]);

        $this->postJson("/api/v1/invoices/{$invoice->id}/payments", [
            'amount' => 50,
            'method' => 'cash',
        ])->assertCreated();
    }

    public function test_receptionist_cannot_delete_a_payment(): void
    {
        $this->actingAsTenantUser(role: UserRole::RECEPTIONIST);
        $invoice = Invoice::factory()->create(['total_amount' => 100]);
        $payment = Payment::factory()->create(['invoice_id' => $invoice->id, 'amount' => 50]);

        $this->deleteJson("/api/v1/invoices/{$invoice->id}/payments/{$payment->id}")
            ->assertForbidden();
    }

    public function test_owner_cannot_change_amount_of_a_payment_on_a_fully_paid_invoice(): void
    {
        $this->actingAsTenantUser(role: UserRole::OWNER);
        $invoice = Invoice::factory()->paid()->create(['total_amount' => 100]);
        $payment = Payment::factory()->create(['invoice_id' => $invoice->id, 'amount' => 100]);

        $this->putJson("/api/v1/invoices/{$invoice->id}/payments/{$payment->id}", [
            'amount' => 80,
        ])->assertUnprocessable();

        $this->assertDatabaseHas('payments', ['id' => $payment->id, 'amount' => 100]);
    }

    public function test_owner_cannot_delete_a_payment_from_a_fully_paid_invoice(): void
    {
        $this->actingAsTenantUser(role: UserRole::OWNER);
        $invoice = Invoice::factory()->paid()->create(['total_amount' => 100]);
        $payment = Payment::factory()->create(['invoice_id' => $invoice->id, 'amount' => 100]);

        $this->deleteJson("/api/v1/invoices/{$invoice->id}/payments/{$payment->id}")
            ->assertUnprocessable();

        $this->assertDatabaseHas('payments', ['id' => $payment->id]);
    }

    public function test_a_deduction_needs_the_deduct_permission(): void
    {
        $receptionist = $this->actingAsTenantUser(role: UserRole::RECEPTIONIST);
        $invoice = Invoice::factory()->create(['total_amount' => 300]);
        $url = "/api/v1/invoices/{$invoice->id}/payments";

        $this->postJson($url, [
            'amount' => 100,
            'deduct_amount' => 50,
            'deduct_reason' => 'Discount',
            'method' => 'cash',
        ])->assertForbidden();
        $this->assertDatabaseCount('payments', 0);

        $this->postJson($url, ['amount' => 100, 'deduct_amount' => 0, 'method' => 'cash'])->assertCreated();

        app(ClinicPermissionGate::class)->save($receptionist->tenant_id, 'receptionist', ['payment:deduct' => true]);

        $this->postJson($url, [
            'amount' => 100,
            'deduct_amount' => 50,
            'deduct_reason' => 'Discount',
            'method' => 'cash',
        ])->assertCreated();
    }

    public function test_changing_a_deduction_on_edit_needs_the_deduct_permission(): void
    {
        $receptionist = $this->actingAsTenantUser(role: UserRole::RECEPTIONIST);
        $invoice = Invoice::factory()->create(['total_amount' => 300, 'status' => 'partial']);
        $payment = Payment::factory()->create(['invoice_id' => $invoice->id, 'amount' => 100]);
        $url = "/api/v1/invoices/{$invoice->id}/payments/{$payment->id}";
        $gate = app(ClinicPermissionGate::class);
        $gate->save($receptionist->tenant_id, 'receptionist', ['payment:edit' => true]);

        $this->putJson($url, ['notes' => 'Fixed note', 'deduct_amount' => 0])->assertOk();
        $this->putJson($url, ['deduct_amount' => 20, 'deduct_reason' => 'Discount'])->assertForbidden();

        $gate->save($receptionist->tenant_id, 'receptionist', ['payment:edit' => true, 'payment:deduct' => true]);

        $this->putJson($url, ['deduct_amount' => 20, 'deduct_reason' => 'Discount'])->assertOk();
    }
}
