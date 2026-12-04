<?php

namespace Tests\Feature\Billing;

use App\Enums\InvoiceStatus;
use App\Enums\UserRole;
use App\Models\Invoice;
use App\Models\Patient;
use App\Models\Payment;
use App\Models\Refund;
use App\Models\User;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Event;
use Tests\TestCase;

/**
 * Billing lists cost the same number of queries for 1 invoice as for 3, and
 * still show the same balances.
 */
class BillingListQueryCountTest extends TestCase
{
    public function test_the_invoices_list_does_not_query_per_invoice(): void
    {
        $this->actingAsTenantUser(role: UserRole::OWNER);
        $this->invoiceWithMoney();
        $this->getJson('/api/v1/invoices')->assertOk(); // warm-up: one-time lookups of the first request
        $one = $this->countQueries(fn () => $this->getJson('/api/v1/invoices')->assertOk());

        $this->invoiceWithMoney();
        $this->invoiceWithMoney();
        $three = $this->countQueries(fn () => $this->getJson('/api/v1/invoices')
            ->assertOk()
            ->assertJsonCount(3, 'data.items'));

        $this->assertSame($one, $three, "1 invoice ran {$one} queries, 3 ran {$three}.");
    }

    public function test_the_dashboard_does_not_query_per_invoice(): void
    {
        $this->actingAsTenantUser(role: UserRole::OWNER);
        $this->invoiceWithMoney();
        $this->getJson('/api/v1/dashboard/overview')->assertOk(); // warm-up
        $one = $this->countQueries(fn () => $this->getJson('/api/v1/dashboard/overview')->assertOk());

        $this->invoiceWithMoney();
        $this->invoiceWithMoney();
        $three = $this->countQueries(fn () => $this->getJson('/api/v1/dashboard/overview')->assertOk());

        $this->assertSame($one, $three, "1 invoice ran {$one} queries, 3 ran {$three}.");
    }

    public function test_list_balances_are_unchanged_with_payments_deductions_and_refunds(): void
    {
        $this->actingAsTenantUser(role: UserRole::OWNER);
        // total 1000, paid 600 + deduction 50 => remaining 350.
        $partial = $this->invoiceWithMoney(paid: 600, deducted: 50);
        // total 1000, paid 1000, refunded 200 => partial again, remaining 200.
        $refunded = $this->invoiceWithMoney(paid: 1000, refunded: 200);
        // A deleted payment does not count. Deleted by reference: two payments
        // made in the same second have the same created_at.
        Payment::factory()->create(['invoice_id' => $partial->id, 'amount' => 300])->delete();

        $expected = [
            $partial->id => (float) $partial->fresh()->remaining_amount,
            $refunded->id => (float) $refunded->fresh()->remaining_amount,
        ];
        $this->assertSame(350.0, $expected[$partial->id]);
        $this->assertSame(200.0, $expected[$refunded->id]);

        $listed = collect($this->getJson('/api/v1/invoices')->assertOk()->json('data.items'))
            ->mapWithKeys(fn (array $row) => [$row['id'] => (float) $row['remaining_amount']])
            ->all();
        $this->assertEquals($expected, $listed);

        $dashboard = collect($this->getJson('/api/v1/dashboard/overview')->assertOk()->json('data.invoices'))
            ->mapWithKeys(fn (array $row) => [$row['id'] => (float) $row['remaining_amount']])
            ->all();
        $this->assertEquals($expected, $dashboard);
    }

    public function test_the_refunds_summary_is_computed_in_the_database_with_the_same_numbers(): void
    {
        $this->actingAsTenantUser(role: UserRole::OWNER);
        $sara = User::factory()->receptionist()->create(['name' => 'Sara']);
        $ali = User::factory()->receptionist()->create(['name' => 'Ali']);
        foreach ([[$sara, 100.10], [$sara, 50.20], [$ali, 25.05]] as [$user, $amount]) {
            Refund::factory()->create([
                'invoice_id' => $this->invoiceWithMoney(paid: 500)->id,
                'amount' => $amount,
                'refunded_by' => $user->id,
            ]);
        }

        $hydrated = 0;
        Event::listen('eloquent.retrieved: '.Refund::class, function () use (&$hydrated): void {
            $hydrated++;
        });

        $response = $this->getJson('/api/v1/refunds?per_page=1')
            ->assertOk()
            ->assertJsonPath('data.summary.total_count', 3)
            ->assertJsonPath('data.summary.total_amount', 175.35);

        $this->assertEqualsCanonicalizing(
            [['id' => $ali->id, 'name' => 'Ali'], ['id' => $sara->id, 'name' => 'Sara']],
            $response->json('data.summary.performers'),
        );

        // Only the page is loaded as models; the summary is SQL.
        $this->assertSame(1, $hydrated);

        // The performers list ignores the refunded_by filter, the totals follow it.
        $this->getJson('/api/v1/refunds?refunded_by='.$sara->id)
            ->assertOk()
            ->assertJsonPath('data.summary.total_count', 2)
            ->assertJsonPath('data.summary.total_amount', 150.3)
            ->assertJsonCount(2, 'data.summary.performers');
    }

    private function invoiceWithMoney(float $paid = 100, float $deducted = 0, float $refunded = 0): Invoice
    {
        $invoice = Invoice::factory()->create([
            'patient_id' => Patient::factory()->create()->id,
            'total_amount' => 1000,
            'status' => InvoiceStatus::PARTIAL,
        ]);
        Payment::factory()->create([
            'invoice_id' => $invoice->id,
            'amount' => $paid,
            'deduct_amount' => $deducted,
            'deduct_reason' => $deducted > 0 ? 'discount' : null,
        ]);
        if ($refunded > 0) {
            Refund::factory()->create(['invoice_id' => $invoice->id, 'amount' => $refunded]);
        }

        return $invoice;
    }

    private function countQueries(callable $request): int
    {
        DB::flushQueryLog();
        DB::enableQueryLog();
        $request();
        $count = count(DB::getQueryLog());
        DB::disableQueryLog();

        return $count;
    }
}
