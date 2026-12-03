<?php

namespace Tests\Feature\Billing;

use App\Enums\InvoiceStatus;
use App\Enums\RefundReasonCode;
use App\Enums\UserRole;
use App\Http\Middleware\EnsureIdempotency;
use App\Models\CashMovement;
use App\Models\Expense;
use App\Models\Invoice;
use App\Models\Payment;
use App\Models\Refund;
use App\Models\User;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Str;
use Laravel\Sanctum\Sanctum;
use RuntimeException;
use Tests\TestCase;

class IdempotencyTest extends TestCase
{
    private const KEY = 'pay-0001-abcdef';

    public function test_a_repeated_payment_with_the_same_key_is_recorded_once(): void
    {
        $this->actingAsTenantUser(role: UserRole::OWNER);
        $invoice = Invoice::factory()->create(['total_amount' => 300]);
        $url = "/api/v1/invoices/{$invoice->id}/payments";
        $payload = ['amount' => 100, 'method' => 'cash'];

        $first = $this->postJson($url, $payload, ['Idempotency-Key' => self::KEY])->assertCreated();
        $second = $this->postJson($url, $payload, ['Idempotency-Key' => self::KEY])
            ->assertCreated()
            ->assertHeader('Idempotent-Replayed', 'true');

        $this->assertSame($first->json('data.id'), $second->json('data.id'));
        $this->assertSame(1, Payment::query()->count());
        $this->assertEquals(200, $invoice->fresh()->remaining_amount);
    }

    public function test_without_the_header_every_request_runs(): void
    {
        $this->actingAsTenantUser(role: UserRole::OWNER);
        $invoice = Invoice::factory()->create(['total_amount' => 300]);
        $url = "/api/v1/invoices/{$invoice->id}/payments";

        $this->postJson($url, ['amount' => 100, 'method' => 'cash'])->assertCreated();
        $this->postJson($url, ['amount' => 100, 'method' => 'cash'])->assertCreated();

        $this->assertSame(2, Payment::query()->count());
    }

    public function test_the_same_key_with_different_data_is_refused(): void
    {
        $this->actingAsTenantUser(role: UserRole::OWNER);
        $invoice = Invoice::factory()->create(['total_amount' => 300]);
        $url = "/api/v1/invoices/{$invoice->id}/payments";

        $this->postJson($url, ['amount' => 100, 'method' => 'cash'], ['Idempotency-Key' => self::KEY])->assertCreated();
        $this->postJson($url, ['amount' => 150, 'method' => 'cash'], ['Idempotency-Key' => self::KEY])
            ->assertUnprocessable()
            ->assertJsonValidationErrors(['idempotency_key']);

        $this->assertSame(1, Payment::query()->count());
    }

    public function test_a_failed_request_releases_the_key(): void
    {
        $this->actingAsTenantUser(role: UserRole::OWNER);
        $invoice = Invoice::factory()->create(['total_amount' => 100]);
        $url = "/api/v1/invoices/{$invoice->id}/payments";

        $this->postJson($url, ['amount' => 150, 'method' => 'cash'], ['Idempotency-Key' => self::KEY])->assertUnprocessable();
        $this->assertDatabaseCount('idempotency_keys', 0);

        $this->postJson($url, ['amount' => 100, 'method' => 'cash'], ['Idempotency-Key' => self::KEY])->assertCreated();
        $this->assertSame(1, Payment::query()->count());
    }

    public function test_a_key_still_running_returns_409(): void
    {
        $user = $this->actingAsTenantUser(role: UserRole::OWNER);
        $invoice = Invoice::factory()->create(['total_amount' => 300]);
        $url = "/api/v1/invoices/{$invoice->id}/payments";
        $payload = ['amount' => 100, 'method' => 'cash'];

        DB::table('idempotency_keys')->insert([
            'id' => (string) Str::orderedUuid(),
            'tenant_id' => $user->tenant_id,
            'user_id' => $user->id,
            'key' => self::KEY,
            'request_hash' => hash('sha256', 'POST '.ltrim($url, '/').' '.json_encode($payload)),
            'created_at' => now(),
        ]);

        $this->postJson($url, $payload, ['Idempotency-Key' => self::KEY])->assertStatus(409);
        $this->assertSame(0, Payment::query()->count());
    }

    public function test_keys_belong_to_one_user(): void
    {
        $owner = $this->actingAsTenantUser(role: UserRole::OWNER);
        $invoice = Invoice::factory()->create(['total_amount' => 300]);
        $url = "/api/v1/invoices/{$invoice->id}/payments";
        $payload = ['amount' => 100, 'method' => 'cash'];

        $this->postJson($url, $payload, ['Idempotency-Key' => self::KEY])->assertCreated();

        Sanctum::actingAs(User::factory()->receptionist()->create(['tenant_id' => $owner->tenant_id]));
        $this->postJson($url, $payload, ['Idempotency-Key' => self::KEY])
            ->assertCreated()
            ->assertHeaderMissing('Idempotent-Replayed');

        $this->assertSame(2, Payment::query()->count());
    }

    public function test_a_malformed_key_is_refused(): void
    {
        $this->actingAsTenantUser(role: UserRole::OWNER);
        $invoice = Invoice::factory()->create(['total_amount' => 300]);

        $this->postJson("/api/v1/invoices/{$invoice->id}/payments", ['amount' => 100, 'method' => 'cash'], ['Idempotency-Key' => 'bad key!'])
            ->assertUnprocessable()
            ->assertJsonValidationErrors(['idempotency_key']);

        $this->assertSame(0, Payment::query()->count());
    }

    public function test_refunds_expenses_and_cash_movements_are_recorded_once(): void
    {
        $this->actingAsTenantUser(role: UserRole::OWNER);
        $invoice = Invoice::factory()->create(['total_amount' => 100, 'status' => InvoiceStatus::PAID]);
        Payment::factory()->create(['invoice_id' => $invoice->id, 'amount' => 100]);

        $requests = [
            ["/api/v1/invoices/{$invoice->id}/refunds", ['amount' => 30, 'reason_code' => RefundReasonCode::DUPLICATE_PAYMENT->value]],
            ['/api/v1/expenses', ['category' => 'rent', 'amount' => 25]],
            ['/api/v1/treasury/cash-movements', ['type' => 'bank_deposit', 'amount' => 40]],
        ];

        foreach ($requests as $i => [$url, $payload]) {
            $key = 'repeat-key-'.$i.'-abc';
            $this->postJson($url, $payload, ['Idempotency-Key' => $key])->assertCreated();
            $this->postJson($url, $payload, ['Idempotency-Key' => $key])->assertCreated()->assertHeader('Idempotent-Replayed', 'true');
        }

        $this->assertSame(1, Refund::query()->count());
        $this->assertSame(1, Expense::query()->count());
        $this->assertSame(1, CashMovement::query()->count());
    }

    public function test_a_thrown_request_releases_the_key_and_rethrows(): void
    {
        $user = $this->actingAsTenantUser(role: UserRole::OWNER);
        $request = Request::create('/api/v1/expenses', 'POST', ['category' => 'rent', 'amount' => 25]);
        $request->headers->set('Idempotency-Key', self::KEY);
        $request->setUserResolver(fn () => $user);
        $failure = new RuntimeException('Inner request failed.');

        try {
            app(EnsureIdempotency::class)->handle($request, function () use ($failure) {
                // The key is claimed before the inner request runs.
                $this->assertDatabaseCount('idempotency_keys', 1);

                throw $failure;
            });
            $this->fail('The inner exception should propagate.');
        } catch (RuntimeException $caught) {
            $this->assertSame($failure, $caught);
        }

        $this->assertDatabaseCount('idempotency_keys', 0);
    }
}
