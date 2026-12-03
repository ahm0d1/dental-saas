<?php

namespace Tests\Feature\Billing;

use App\Enums\InvoiceStatus;
use App\Enums\RefundReasonCode;
use App\Enums\UserRole;
use App\Models\Invoice;
use App\Models\InvoiceItem;
use App\Models\Payment;
use Tests\TestCase;

class MoneyValidationTest extends TestCase
{
    protected function setUp(): void
    {
        parent::setUp();

        $this->actingAsTenantUser(role: UserRole::OWNER);
    }

    public function test_payment_rejects_three_decimals_exponents_and_overflow(): void
    {
        $invoice = Invoice::factory()->create(['total_amount' => 100, 'status' => InvoiceStatus::UNPAID]);
        $url = "/api/v1/invoices/{$invoice->id}/payments";

        foreach (['10.005', '1e1', '100000000'] as $amount) {
            $this->postJson($url, ['amount' => $amount, 'method' => 'cash'])
                ->assertUnprocessable()
                ->assertJsonValidationErrors(['amount']);
        }

        $this->postJson($url, [
            'amount' => 10,
            'deduct_amount' => '0.001',
            'deduct_reason' => 'Discount',
            'method' => 'cash',
        ])->assertUnprocessable()->assertJsonValidationErrors(['deduct_amount']);

        $this->assertSame(0, $invoice->payments()->count());

        $this->postJson($url, ['amount' => '99.99', 'method' => 'cash'])->assertCreated();

        $invoice->refresh();
        $this->assertSame(InvoiceStatus::PARTIAL, $invoice->status);
        $this->assertEquals(0.01, $invoice->remaining_amount);
    }

    public function test_payment_business_rules_still_apply_after_moving_them_to_the_service(): void
    {
        $invoice = Invoice::factory()->create(['total_amount' => 100, 'status' => InvoiceStatus::UNPAID]);
        $url = "/api/v1/invoices/{$invoice->id}/payments";

        $this->postJson($url, ['amount' => 0, 'method' => 'cash'])
            ->assertUnprocessable()
            ->assertJsonValidationErrors(['amount']);

        $this->postJson($url, ['amount' => 10, 'deduct_amount' => 5, 'method' => 'cash'])
            ->assertUnprocessable()
            ->assertJsonValidationErrors(['deduct_reason']);

        $this->postJson($url, ['amount' => '100.01', 'method' => 'cash'])
            ->assertUnprocessable()
            ->assertJsonValidationErrors(['amount']);

        $this->assertSame(0, $invoice->payments()->count());
    }

    public function test_payment_errors_follow_the_request_language(): void
    {
        $invoice = Invoice::factory()->create(['total_amount' => 100, 'status' => InvoiceStatus::UNPAID]);
        $url = "/api/v1/invoices/{$invoice->id}/payments";
        $payload = ['amount' => 10, 'deduct_amount' => 5, 'method' => 'cash'];

        $this->withHeader('Accept-Language', 'ar')
            ->postJson($url, $payload)
            ->assertUnprocessable()
            ->assertJsonPath('errors.deduct_reason.0', __('billing.deduct_reason_required', [], 'ar'));

        $this->withHeader('Accept-Language', 'en')
            ->postJson($url, ['amount' => '100.01', 'method' => 'cash'])
            ->assertUnprocessable()
            ->assertJsonPath('errors.amount.0', __('billing.payment_exceeds_remaining', [
                'applied' => '100.01',
                'remaining' => '100.00',
            ], 'en'));
    }

    public function test_payment_update_rejects_null_money_fields_and_missing_deduct_reason(): void
    {
        $invoice = Invoice::factory()->create(['total_amount' => 100, 'status' => InvoiceStatus::PARTIAL]);
        $payment = Payment::factory()->create(['invoice_id' => $invoice->id, 'amount' => 40]);
        $url = "/api/v1/invoices/{$invoice->id}/payments/{$payment->id}";

        $this->putJson($url, ['deduct_amount' => null])->assertUnprocessable()->assertJsonValidationErrors(['deduct_amount']);
        $this->putJson($url, ['amount' => '40.555'])->assertUnprocessable()->assertJsonValidationErrors(['amount']);
        $this->putJson($url, ['deduct_amount' => 10])->assertUnprocessable()->assertJsonValidationErrors(['deduct_reason']);

        $this->putJson($url, ['notes' => 'Front desk note'])->assertOk();

        $payment->refresh();
        $this->assertSame('40.00', (string) $payment->amount);
        $this->assertSame('0.00', (string) $payment->deduct_amount);
        $this->assertSame('Front desk note', $payment->notes);
    }

    public function test_payment_from_another_invoice_is_not_found(): void
    {
        $invoice = Invoice::factory()->create(['total_amount' => 100, 'status' => InvoiceStatus::PARTIAL]);
        $other = Invoice::factory()->create(['total_amount' => 100, 'status' => InvoiceStatus::PARTIAL]);
        $payment = Payment::factory()->create(['invoice_id' => $other->id, 'amount' => 40]);

        $this->putJson("/api/v1/invoices/{$invoice->id}/payments/{$payment->id}", ['notes' => 'x'])->assertNotFound();
        $this->deleteJson("/api/v1/invoices/{$invoice->id}/payments/{$payment->id}")->assertNotFound();

        $this->assertNotSoftDeleted('payments', ['id' => $payment->id]);
    }

    public function test_invoice_item_prices_reject_malformed_values_with_422_not_500(): void
    {
        $invoice = Invoice::factory()->create(['total_amount' => 250, 'status' => InvoiceStatus::UNPAID]);
        $item = InvoiceItem::factory()->create([
            'invoice_id' => $invoice->id,
            'description' => 'Manual line',
            'price' => 250,
            'quantity' => 1,
        ]);

        foreach (['1e3', ['x'], '10.123', '100000000'] as $price) {
            $this->putJson("/api/v1/invoices/{$invoice->id}/items/{$item->id}", ['price' => $price])
                ->assertUnprocessable()
                ->assertJsonValidationErrors(['price']);
        }

        $this->postJson("/api/v1/invoices/{$invoice->id}/items", [
            'description' => 'Manual extra line',
            'price' => '10.123',
            'quantity' => 1,
        ])->assertUnprocessable()->assertJsonValidationErrors(['price']);

        $this->postJson("/api/v1/invoice-items/{$item->id}/reprice-done", [
            'price' => '5.555',
            'reason' => 'Typo',
        ])->assertUnprocessable()->assertJsonValidationErrors(['price']);

        $this->assertSame('250.00', (string) $item->fresh()->price);
    }

    public function test_refund_amount_above_column_max_is_rejected(): void
    {
        $invoice = Invoice::factory()->create(['total_amount' => 100, 'status' => InvoiceStatus::PARTIAL]);
        Payment::factory()->create(['invoice_id' => $invoice->id, 'amount' => 50]);

        $this->postJson("/api/v1/invoices/{$invoice->id}/refunds", [
            'reason_code' => RefundReasonCode::DUPLICATE_PAYMENT->value,
            'amount' => '100000000',
        ])->assertUnprocessable()->assertJsonValidationErrors(['amount']);
    }
}
