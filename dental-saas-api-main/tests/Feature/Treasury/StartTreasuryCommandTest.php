<?php

namespace Tests\Feature\Treasury;

use App\Enums\AuditAction;
use App\Enums\InvoiceStatus;
use App\Models\AuditLog;
use App\Models\CashClosing;
use App\Models\Invoice;
use App\Models\Payment;
use App\Models\Tenant;
use App\Models\User;
use App\Support\Tenancy\CurrentTenant;
use App\Treasury\Money;
use Carbon\CarbonImmutable;
use Illuminate\Support\Carbon;
use Illuminate\Support\Facades\Artisan;
use Illuminate\Testing\PendingCommand;
use Laravel\Sanctum\Sanctum;
use PHPUnit\Framework\Attributes\DataProvider;
use Symfony\Component\Console\Command\Command;
use Tests\TestCase;

class StartTreasuryCommandTest extends TestCase
{
    private const GO_LIVE = '2026-11-06';

    private const CLOSING = '2026-11-05';

    private const CASH = '150.50';

    protected function setUp(): void
    {
        parent::setUp();

        // 10:00 in Cairo on Nov 6. Clinic today is 2026-11-06.
        $this->travelTo(Carbon::parse('2026-11-06 08:00:00', 'UTC'));
    }

    #[DataProvider('tenantKeys')]
    public function test_it_sets_the_starting_closing_for_a_clinic(string $keyName): void
    {
        [$tenant, $owner] = $this->clinic();
        $other = Tenant::factory()->create();
        $invoice = Invoice::factory()->create([
            'total_amount' => 1000,
            'status' => InvoiceStatus::PARTIAL,
            'created_by' => $owner->id,
        ]);
        $payment = Payment::factory()->make([
            'invoice_id' => $invoice->id,
            'amount' => 800,
            'method' => 'cash',
            'received_by' => $owner->id,
        ]);
        $payment->business_date = self::CLOSING;
        $payment->save();

        $key = $keyName === 'id' ? $tenant->id : $tenant->subdomain;

        $this->confirmStart($key, $tenant->name, self::GO_LIVE, '150.5')
            ->expectsOutputToContain($this->successLine($tenant->name, self::CLOSING, self::GO_LIVE, self::CASH))
            ->assertSuccessful();

        $this->assertNull(app(CurrentTenant::class)->id());
        $this->assertSame(0, CashClosing::withoutGlobalScope('tenant')->where('tenant_id', $other->id)->count());

        app(CurrentTenant::class)->set($tenant->id);

        $closing = CashClosing::query()->firstOrFail();
        $this->assertSame(1, CashClosing::query()->count());
        $this->assertSame($tenant->id, $closing->tenant_id);
        $this->assertSame(self::CLOSING, $closing->business_date->format('Y-m-d'));
        $this->assertSame(self::CASH, (string) $closing->opening_cash);
        $this->assertSame(self::CASH, (string) $closing->expected_cash);
        $this->assertSame(self::CASH, (string) $closing->counted_cash);
        $this->assertSame('بداية الخزينة', $closing->notes);
        $this->assertFalse($closing->auto_closed);
        $this->assertNull($closing->closed_by);
        $this->assertNull($closing->counted_by);
        $this->assertNull($closing->reopened_at);
        $this->assertNotNull($closing->closed_at);
        $this->assertNotNull($closing->counted_at);
        $this->assertTrue($closing->closed_at->equalTo($closing->counted_at));

        $log = AuditLog::query()->where('auditable_id', $closing->id)->firstOrFail();
        $this->assertSame(1, AuditLog::query()->where('auditable_id', $closing->id)->count());
        $this->assertNull($log->user_id);
        $this->assertSame(AuditAction::CREATED, $log->action);
        $this->assertSame($closing->getMorphClass(), $log->auditable_type);
        $this->assertSame($closing->id, $log->auditable_id);
        $this->assertNull($log->old_values);
        $this->assertSame($closing->id, $log->new_values['id']);
        $this->assertSame($tenant->id, $log->new_values['tenant_id']);
        $this->assertSame(self::CASH, $log->new_values['opening_cash']);
        $this->assertSame(self::CASH, $log->new_values['expected_cash']);
        $this->assertSame(self::CASH, $log->new_values['counted_cash']);
        $this->assertSame('بداية الخزينة', $log->new_values['notes']);
        $this->assertFalse($log->new_values['auto_closed']);
        $this->assertNull($log->new_values['closed_by']);
        $this->assertNull($log->new_values['counted_by']);
        $this->assertNull($log->new_values['reopened_at']);

        Sanctum::actingAs($owner);

        $this->putJson("/api/v1/invoices/{$invoice->id}/payments/{$payment->id}", ['notes' => 'x'])
            ->assertUnprocessable()
            ->assertJsonValidationErrors(['business_date']);

        $this->getJson('/api/v1/treasury/days/'.self::GO_LIVE)
            ->assertOk()
            ->assertJsonPath('data.opening_cash', self::CASH);

        $live = Invoice::factory()->create([
            'total_amount' => 100,
            'status' => InvoiceStatus::UNPAID,
            'created_by' => $owner->id,
        ]);

        $this->postJson("/api/v1/invoices/{$live->id}/payments", ['amount' => 20, 'method' => 'cash'])
            ->assertCreated()
            ->assertJsonPath('data.business_date', self::GO_LIVE);
    }

    public function test_declined_confirmation_writes_nothing(): void
    {
        [$tenant] = $this->clinic();

        $this->confirmStart($tenant->subdomain, $tenant->name, self::GO_LIVE, self::CASH, 'no')
            ->expectsOutputToContain('Treasury start cancelled.')
            ->assertFailed();

        $this->assertNull(app(CurrentTenant::class)->id());
        app(CurrentTenant::class)->set($tenant->id);
        $this->assertSame(0, CashClosing::query()->count());
        $this->assertSame(0, AuditLog::query()->where('auditable_type', (new CashClosing)->getMorphClass())->count());
    }

    public function test_no_interaction_refuses_without_writing(): void
    {
        [$tenant] = $this->clinic();

        $exit = Artisan::call('treasury:start', [
            'tenant' => $tenant->subdomain,
            '--date' => self::GO_LIVE,
            '--cash' => self::CASH,
            '--no-interaction' => true,
        ]);

        $this->assertSame(Command::FAILURE, $exit);
        $this->assertStringContainsString('Treasury start cancelled.', Artisan::output());
        $this->assertNull(app(CurrentTenant::class)->id());
        app(CurrentTenant::class)->set($tenant->id);
        $this->assertSame(0, CashClosing::query()->count());
        $this->assertSame(0, AuditLog::query()->where('auditable_type', (new CashClosing)->getMorphClass())->count());
    }

    public function test_unknown_tenant_is_refused_without_a_prompt(): void
    {
        $this->artisan('treasury:start', [
            'tenant' => 'missing-clinic',
            '--date' => self::GO_LIVE,
            '--cash' => self::CASH,
        ])->expectsOutputToContain('Clinic not found.')->assertFailed();

        $this->artisan('treasury:start', [
            'tenant' => '00000000-0000-4000-8000-000000000000',
            '--date' => self::GO_LIVE,
            '--cash' => self::CASH,
        ])->expectsOutputToContain('Clinic not found.')->assertFailed();

        $this->assertSame(0, CashClosing::withoutGlobalScope('tenant')->count());
    }

    public function test_an_existing_closing_is_refused_without_a_prompt(): void
    {
        [$tenant] = $this->clinic();
        CashClosing::factory()->create(['business_date' => '2026-11-01']);

        $this->artisan('treasury:start', $this->parameters($tenant->subdomain, self::GO_LIVE, self::CASH))
            ->expectsOutputToContain('This clinic already has a treasury closing.')
            ->assertFailed();

        app(CurrentTenant::class)->set($tenant->id);
        $this->assertSame(1, CashClosing::query()->count());
        $this->assertSame('2026-11-01', CashClosing::query()->firstOrFail()->business_date->format('Y-m-d'));
    }

    public function test_a_reopened_closing_is_refused_without_a_prompt(): void
    {
        [$tenant] = $this->clinic();
        CashClosing::factory()->create([
            'business_date' => '2026-11-01',
            'reopened_at' => now(),
        ]);

        $this->artisan('treasury:start', $this->parameters($tenant->subdomain, self::GO_LIVE, self::CASH))
            ->expectsOutputToContain('This clinic already has a treasury closing.')
            ->assertFailed();

        app(CurrentTenant::class)->set($tenant->id);
        $closing = CashClosing::query()->firstOrFail();
        $this->assertSame(1, CashClosing::query()->count());
        $this->assertNotNull($closing->reopened_at);
    }

    #[DataProvider('invalidCash')]
    public function test_invalid_cash_is_refused_without_a_prompt(?string $cash): void
    {
        [$tenant] = $this->clinic();

        $parameters = [
            'tenant' => $tenant->subdomain,
            '--date' => self::GO_LIVE,
        ];

        if ($cash !== null) {
            $parameters['--cash'] = $cash;
        }

        $this->artisan('treasury:start', $parameters)->assertFailed();

        app(CurrentTenant::class)->set($tenant->id);
        $this->assertSame(0, CashClosing::query()->count());
    }

    public function test_zero_cash_is_accepted(): void
    {
        [$tenant] = $this->clinic();

        $this->confirmStart($tenant->subdomain, $tenant->name, self::GO_LIVE, '0')
            ->assertSuccessful();

        app(CurrentTenant::class)->set($tenant->id);
        $closing = CashClosing::query()->firstOrFail();
        $this->assertSame('0.00', (string) $closing->opening_cash);
        $this->assertSame('0.00', (string) $closing->expected_cash);
        $this->assertSame('0.00', (string) $closing->counted_cash);
    }

    public function test_a_date_two_days_ahead_is_refused_without_a_prompt(): void
    {
        [$tenant] = $this->clinic();

        $this->artisan('treasury:start', $this->parameters($tenant->subdomain, '2026-11-08', self::CASH))
            ->expectsOutputToContain('Go-live date must be on or before 2026-11-07.')
            ->assertFailed();

        app(CurrentTenant::class)->set($tenant->id);
        $this->assertSame(0, CashClosing::query()->count());
    }

    public function test_tomorrow_closes_today_and_new_payments_land_on_tomorrow(): void
    {
        [$tenant, $owner] = $this->clinic();

        $this->confirmStart($tenant->subdomain, $tenant->name, '2026-11-07', '40.00')
            ->assertSuccessful();

        $this->assertNull(app(CurrentTenant::class)->id());
        app(CurrentTenant::class)->set($tenant->id);

        $this->assertSame('2026-11-06', CashClosing::query()->firstOrFail()->business_date->format('Y-m-d'));

        Sanctum::actingAs($owner);
        $invoice = Invoice::factory()->create([
            'total_amount' => 100,
            'status' => InvoiceStatus::UNPAID,
            'created_by' => $owner->id,
        ]);

        $this->postJson("/api/v1/invoices/{$invoice->id}/payments", ['amount' => 20, 'method' => 'cash'])
            ->assertCreated()
            ->assertJsonPath('data.business_date', '2026-11-07');
    }

    public function test_today_closes_yesterday(): void
    {
        [$tenant] = $this->clinic();

        $this->confirmStart($tenant->subdomain, $tenant->name, self::GO_LIVE, '25.00')
            ->assertSuccessful();

        app(CurrentTenant::class)->set($tenant->id);
        $this->assertSame(self::CLOSING, CashClosing::query()->firstOrFail()->business_date->format('Y-m-d'));
    }

    /**
     * @return array<string, array{0: string}>
     */
    public static function tenantKeys(): array
    {
        return [
            'subdomain' => ['subdomain'],
            'id' => ['id'],
        ];
    }

    /**
     * @return array<string, array{0: string|null}>
     */
    public static function invalidCash(): array
    {
        return [
            'negative' => ['-1'],
            'three decimals' => ['1.005'],
            'words' => ['abc'],
            'over max' => ['100000000'],
            'missing' => [null],
        ];
    }

    /**
     * @return array{Tenant, User}
     */
    private function clinic(): array
    {
        $tenant = Tenant::factory()->create();
        app(CurrentTenant::class)->set($tenant->id);
        $owner = User::factory()->owner()->create();

        return [$tenant, $owner];
    }

    private function confirmStart(string $tenantKey, string $tenantName, string $goLiveDate, string $cash, string $answer = 'yes'): PendingCommand
    {
        $normalized = Money::of($cash);
        $closingDate = CarbonImmutable::parse($goLiveDate)->subDay()->toDateString();

        return $this->artisan('treasury:start', $this->parameters($tenantKey, $goLiveDate, $cash))
            ->expectsConfirmation(
                "Set the treasury start for {$tenantName}? Closing {$closingDate} carries {$normalized} into {$goLiveDate}.",
                $answer,
            );
    }

    /**
     * @return array<string, string>
     */
    private function parameters(string $tenantKey, string $goLiveDate, string $cash): array
    {
        return [
            'tenant' => $tenantKey,
            '--date' => $goLiveDate,
            '--cash' => $cash,
        ];
    }

    private function successLine(string $tenantName, string $closingDate, string $goLiveDate, string $cash): string
    {
        return "Treasury start set for {$tenantName}. Closing {$closingDate}, go-live {$goLiveDate}, cash {$cash}.";
    }
}
