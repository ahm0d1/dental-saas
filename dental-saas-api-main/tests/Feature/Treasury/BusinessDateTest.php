<?php

namespace Tests\Feature\Treasury;

use App\Enums\InvoiceStatus;
use App\Enums\RefundReasonCode;
use App\Enums\UserRole;
use App\Models\Expense;
use App\Models\Invoice;
use App\Models\Payment;
use App\Models\Refund;
use App\Support\Roles\ClinicPermissionCatalog;
use Illuminate\Support\Carbon;
use Tests\TestCase;

class BusinessDateTest extends TestCase
{
    protected function setUp(): void
    {
        parent::setUp();

        $this->actingAsTenantUser(role: UserRole::OWNER);

        // 22:30 UTC on Nov 6 is 00:30 on Nov 7 in Cairo.
        $this->travelTo(Carbon::parse('2026-11-06 22:30:00', 'UTC'));
    }

    public function test_money_rows_get_the_clinic_local_day(): void
    {
        $invoice = Invoice::factory()->create(['total_amount' => 100, 'status' => InvoiceStatus::UNPAID]);

        $paymentId = $this->postJson("/api/v1/invoices/{$invoice->id}/payments", [
            'amount' => 50,
            'method' => 'cash',
        ])->assertCreated()
            ->assertJsonPath('data.business_date', '2026-11-07')
            ->json('data.id');

        $refundId = $this->postJson("/api/v1/invoices/{$invoice->id}/refunds", [
            'amount' => 10,
            'reason_code' => RefundReasonCode::DUPLICATE_PAYMENT->value,
        ])->assertCreated()
            ->assertJsonPath('data.business_date', '2026-11-07')
            ->json('data.id');

        $expenseId = $this->postJson('/api/v1/expenses', [
            'category' => 'rent',
            'amount' => 100,
        ])->assertCreated()
            ->assertJsonPath('data.expense_date', '2026-11-07')
            ->assertJsonPath('data.business_date', '2026-11-07')
            ->assertJsonPath('data.method', 'cash')
            ->json('data.id');

        $this->assertSame('2026-11-07', Payment::query()->findOrFail($paymentId)->business_date->format('Y-m-d'));
        $this->assertSame('2026-11-07', Refund::query()->findOrFail($refundId)->business_date->format('Y-m-d'));
        $this->assertSame('2026-11-07', Expense::query()->findOrFail($expenseId)->expense_date->format('Y-m-d'));
    }

    public function test_business_date_cannot_be_sent_by_the_client(): void
    {
        $invoice = Invoice::factory()->create(['total_amount' => 100, 'status' => InvoiceStatus::UNPAID]);

        $this->postJson("/api/v1/invoices/{$invoice->id}/payments", [
            'amount' => 50,
            'method' => 'cash',
            'business_date' => '2020-01-01',
        ])->assertCreated()->assertJsonPath('data.business_date', '2026-11-07');

        $this->postJson('/api/v1/expenses', [
            'category' => 'rent',
            'amount' => 100,
            'expense_date' => '2020-01-01',
        ])->assertCreated()->assertJsonPath('data.expense_date', '2026-11-07');
    }

    public function test_expense_method_is_validated_and_defaults_to_cash(): void
    {
        $this->postJson('/api/v1/expenses', ['category' => 'rent', 'amount' => 2000, 'method' => 'transfer'])
            ->assertCreated()
            ->assertJsonPath('data.method', 'transfer');

        $this->postJson('/api/v1/expenses', ['category' => 'rent', 'amount' => 2000, 'method' => 'bitcoin'])
            ->assertUnprocessable()
            ->assertJsonValidationErrors(['method']);

        $this->postJson('/api/v1/invoices/'.Invoice::factory()->create(['total_amount' => 100])->id.'/payments', [
            'amount' => 10,
            'method' => 'bitcoin',
        ])->assertUnprocessable()->assertJsonValidationErrors(['method']);
    }

    public function test_treasury_permission_keys_per_role(): void
    {
        $expected = [
            'treasury:view' => ['owner' => true, 'doctor' => false, 'receptionist' => true],
            'treasury:close' => ['owner' => true, 'doctor' => false, 'receptionist' => true],
            'cashMovement:create' => ['owner' => true, 'doctor' => false, 'receptionist' => true],
            'treasury:history' => ['owner' => true, 'doctor' => false, 'receptionist' => false],
            'treasury:reopen' => ['owner' => true, 'doctor' => false, 'receptionist' => false],
            'treasury:review' => ['owner' => true, 'doctor' => false, 'receptionist' => false],
        ];

        foreach ($expected as $key => $roles) {
            $this->assertArrayHasKey($key, ClinicPermissionCatalog::labels());

            foreach ($roles as $role => $allowed) {
                $this->assertSame($allowed, ClinicPermissionCatalog::baseline()[$role][$key], $role.' baseline '.$key);
                $this->assertSame($allowed, ClinicPermissionCatalog::matrix()[$role][$key], $role.' matrix '.$key);
            }
        }
    }
}
