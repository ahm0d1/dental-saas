<?php

namespace App\Console\Commands;

use App\Enums\AuditAction;
use App\Models\AuditLog;
use App\Models\CashClosing;
use App\Models\Tenant;
use App\Support\Tenancy\CurrentTenant;
use App\Support\Validation\MoneyAmountRules;
use App\Treasury\BusinessDay;
use App\Treasury\Money;
use Carbon\CarbonImmutable;
use Illuminate\Console\Command;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Validator;
use Illuminate\Support\Str;

/**
 * One-time starting cash for a clinic that is about to go live.
 * The closing is the day before --date, so that day opens with --cash and earlier days stay frozen.
 */
class StartTreasury extends Command
{
    private const NOTE = 'بداية الخزينة';

    protected $signature = 'treasury:start
        {tenant : Clinic id or subdomain}
        {--date= : Go-live date (Y-m-d)}
        {--cash= : Cash in the drawer when that day opens}';

    protected $description = 'Set the treasury starting cash for one clinic before go-live';

    public function handle(CurrentTenant $currentTenant, BusinessDay $businessDay): int
    {
        $tenant = $this->findTenant();

        if (! $tenant instanceof Tenant) {
            $this->error('Clinic not found.');

            return self::FAILURE;
        }

        $currentTenant->set($tenant->id);

        try {
            return $this->start($tenant, $businessDay);
        } finally {
            $currentTenant->clear();
        }
    }

    private function start(Tenant $tenant, BusinessDay $businessDay): int
    {
        $input = $this->validatedInput();

        if ($input === null) {
            return self::FAILURE;
        }

        [$goLiveDate, $cash] = $input;

        $latest = CarbonImmutable::parse($businessDay->today())->addDay()->toDateString();

        if ($goLiveDate > $latest) {
            $this->error("Go-live date must be on or before {$latest}.");

            return self::FAILURE;
        }

        if (CashClosing::query()->exists()) {
            $this->error('This clinic already has a treasury closing.');

            return self::FAILURE;
        }

        $closingDate = CarbonImmutable::parse($goLiveDate)->subDay()->toDateString();

        // Default is no, so --no-interaction refuses and writes nothing.
        if (! $this->confirm($this->confirmationQuestion($tenant, $goLiveDate, $closingDate, $cash), false)) {
            $this->error('Treasury start cancelled.');

            return self::FAILURE;
        }

        $written = DB::transaction(function () use ($businessDay, $closingDate, $cash): bool {
            $businessDay->lockClinic(exclusive: true);

            if (CashClosing::query()->exists()) {
                return false;
            }

            $now = now();

            /** @var CashClosing $closing */
            $closing = CashClosing::query()->create([
                'business_date' => $closingDate,
                'opening_cash' => $cash,
                'expected_cash' => $cash,
                'auto_closed' => false,
                'closed_by' => null,
                'closed_at' => $now,
                'counted_cash' => $cash,
                'notes' => self::NOTE,
                'counted_by' => null,
                'counted_at' => $now,
                'reopened_at' => null,
            ]);

            AuditLog::query()->create([
                'user_id' => null,
                'action' => AuditAction::CREATED,
                'auditable_type' => $closing->getMorphClass(),
                'auditable_id' => $closing->getKey(),
                'old_values' => null,
                'new_values' => $closing->getAttributes(),
            ]);

            return true;
        });

        if ($written === false) {
            $this->error('This clinic already has a treasury closing.');

            return self::FAILURE;
        }

        $this->info("Treasury start set for {$tenant->name}. Closing {$closingDate}, go-live {$goLiveDate}, cash {$cash}.");

        return self::SUCCESS;
    }

    private function findTenant(): ?Tenant
    {
        $key = $this->argument('tenant');

        if ($key === '') {
            return null;
        }

        if (Str::isUuid($key)) {
            return Tenant::query()->whereKey($key)->first();
        }

        return Tenant::query()->whereRaw('lower(subdomain) = ?', [strtolower((string) $key)])->first();
    }

    /**
     * @return array{0: string, 1: string}|null
     */
    private function validatedInput(): ?array
    {
        $validator = Validator::make(
            [
                'date' => $this->option('date'),
                'cash' => $this->option('cash'),
            ],
            [
                'date' => ['required', 'date_format:Y-m-d'],
                'cash' => ['required', ...MoneyAmountRules::twoDecimalBase()],
            ],
        );

        if ($validator->fails()) {
            $this->error((string) $validator->errors()->first());

            return null;
        }

        $valid = $validator->validated();
        $date = $valid['date'] ?? null;
        $cash = $valid['cash'] ?? null;

        if (! is_string($date) || ! is_scalar($cash)) {
            $this->error('Go-live date and cash are required.');

            return null;
        }

        return [$date, Money::of($cash)];
    }

    private function confirmationQuestion(Tenant $tenant, string $goLiveDate, string $closingDate, string $cash): string
    {
        return "Set the treasury start for {$tenant->name}? Closing {$closingDate} carries {$cash} into {$goLiveDate}.";
    }
}
