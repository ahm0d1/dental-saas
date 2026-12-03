<?php

namespace App\Console\Commands;

use App\Models\Tenant;
use App\Services\DefaultTreatmentTemplatesProvisioner;
use App\Support\Tenancy\CurrentTenant;
use Illuminate\Console\Command;
use Illuminate\Support\Collection;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Str;

class ProvisionClinicDefaults extends Command
{
    protected $signature = 'clinic:provision-defaults
        {tenant? : Clinic id or subdomain}
        {--all : Add missing defaults to every clinic}
        {--dry-run : Show the rows that would be added}';

    protected $description = 'Add missing default treatment templates without changing existing rows';

    public function handle(CurrentTenant $currentTenant, DefaultTreatmentTemplatesProvisioner $provisioner): int
    {
        $clinics = $this->clinics();

        if (is_int($clinics)) {
            return $clinics;
        }

        $dryRun = (bool) $this->option('dry-run');

        foreach ($clinics as $clinic) {
            $currentTenant->set($clinic->id);

            try {
                $missing = $provisioner->missing();

                if (! $dryRun && $missing !== []) {
                    DB::transaction(function () use ($provisioner): void {
                        $provisioner->provision();
                    });
                }
            } finally {
                $currentTenant->clear();
            }

            $this->line($clinic->subdomain.' ('.$clinic->id.')');

            if ($missing === []) {
                $this->line('  nothing to add');

                continue;
            }

            $verb = $dryRun ? 'would add' : 'added';

            foreach ($missing as $row) {
                $this->line('  '.$verb.': '.$row['name_en'].' ('.$row['name_ar'].')');
            }
        }

        return self::SUCCESS;
    }

    /**
     * @return Collection<int, Tenant>|int
     */
    private function clinics(): Collection|int
    {
        $tenantKey = $this->argument('tenant');
        $key = is_string($tenantKey) ? trim($tenantKey) : '';
        $all = (bool) $this->option('all');

        if ($key === '' && ! $all) {
            $this->error('Pass a clinic id or subdomain, or use --all.');

            return self::FAILURE;
        }

        if ($key !== '' && $all) {
            $this->error('Pass a clinic or --all, not both.');

            return self::FAILURE;
        }

        if ($all) {
            return Tenant::query()->orderBy('subdomain')->get();
        }

        $clinic = Str::isUuid($key)
            ? Tenant::query()->whereKey($key)->first()
            : Tenant::query()->whereRaw('lower(subdomain) = ?', [strtolower($key)])->first();

        if (! $clinic instanceof Tenant) {
            $this->error('Clinic not found.');

            return self::FAILURE;
        }

        return new Collection([$clinic]);
    }
}
