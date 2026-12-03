<?php

namespace App\Console\Commands;

use App\Enums\TenantStatus;
use App\Models\Tenant;
use App\Support\Audit\SystemAudit;
use App\Support\Tenancy\CurrentTenant;
use App\Treasury\DayClosing;
use Carbon\CarbonImmutable;
use Illuminate\Console\Command;
use Throwable;

/**
 * Scheduled every five minutes. Closes, per active clinic, every ended treasury day with money rows, oldest first.
 */
class AutoCloseTreasuryDays extends Command
{
    protected $signature = 'treasury:auto-close';

    protected $description = 'Close ended treasury days of every active clinic';

    public function handle(DayClosing $dayClosing, CurrentTenant $currentTenant): int
    {
        $now = CarbonImmutable::now();
        $failed = false;

        $tenantIds = Tenant::query()->where('status', TenantStatus::ACTIVE)->pluck('id');

        foreach ($tenantIds as $tenantId) {
            $currentTenant->set((string) $tenantId);

            try {
                foreach (SystemAudit::run(fn (): array => $dayClosing->autoClose($now)) as $closing) {
                    $this->info("Closed {$closing->business_date->format('Y-m-d')} for clinic {$tenantId}.");
                }
            } catch (Throwable $exception) {
                $failed = true;
                report($exception);
                $this->error("Clinic {$tenantId}: {$exception->getMessage()}");
            } finally {
                $currentTenant->clear();
            }
        }

        return $failed ? self::FAILURE : self::SUCCESS;
    }
}
