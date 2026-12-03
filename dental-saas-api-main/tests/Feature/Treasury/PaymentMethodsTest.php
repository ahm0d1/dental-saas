<?php

namespace Tests\Feature\Treasury;

use App\Enums\InvoiceStatus;
use App\Enums\UserRole;
use App\Models\Invoice;
use App\Models\Payment;
use Illuminate\Support\Carbon;
use Tests\TestCase;

class PaymentMethodsTest extends TestCase
{
    protected function setUp(): void
    {
        parent::setUp();

        $this->actingAsTenantUser(role: UserRole::OWNER);
        $this->travelTo(Carbon::parse('2026-11-06 08:00:00', 'UTC'));
    }

    public function test_new_payments_accept_instapay_and_wallet_but_not_other(): void
    {
        $invoice = Invoice::factory()->create(['total_amount' => 1000, 'status' => InvoiceStatus::UNPAID]);
        $url = "/api/v1/invoices/{$invoice->id}/payments";

        $this->postJson($url, ['amount' => 100, 'method' => 'instapay'])->assertCreated()->assertJsonPath('data.method', 'instapay');
        $this->postJson($url, ['amount' => 100, 'method' => 'wallet'])->assertCreated()->assertJsonPath('data.method', 'wallet');
        $this->postJson($url, ['amount' => 100, 'method' => 'other'])
            ->assertUnprocessable()
            ->assertJsonValidationErrors(['method']);

        $this->getJson('/api/v1/treasury/days/2026-11-06')
            ->assertOk()
            ->assertJsonPath('data.by_method.payments.instapay', '100.00')
            ->assertJsonPath('data.by_method.payments.wallet', '100.00')
            ->assertJsonPath('data.cash.payments', '0.00');
    }

    public function test_new_expenses_cannot_use_other(): void
    {
        $this->postJson('/api/v1/expenses', ['category' => 'rent', 'amount' => 100, 'method' => 'wallet'])
            ->assertCreated()
            ->assertJsonPath('data.method', 'wallet');

        $this->postJson('/api/v1/expenses', ['category' => 'rent', 'amount' => 100, 'method' => 'other'])
            ->assertUnprocessable()
            ->assertJsonValidationErrors(['method']);
    }

    public function test_an_old_other_payment_keeps_its_method_but_no_payment_switches_to_other(): void
    {
        $invoice = Invoice::factory()->create(['total_amount' => 1000, 'status' => InvoiceStatus::PARTIAL]);
        $old = Payment::factory()->create(['invoice_id' => $invoice->id, 'amount' => 100, 'method' => 'other']);
        $cash = Payment::factory()->create(['invoice_id' => $invoice->id, 'amount' => 100, 'method' => 'cash']);

        $this->putJson("/api/v1/invoices/{$invoice->id}/payments/{$old->id}", ['method' => 'other', 'notes' => 'Old row'])
            ->assertOk()
            ->assertJsonPath('data.method', 'other');

        $this->putJson("/api/v1/invoices/{$invoice->id}/payments/{$cash->id}", ['method' => 'other'])
            ->assertUnprocessable()
            ->assertJsonValidationErrors(['method']);
    }
}
