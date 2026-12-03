<?php

namespace App\Console\Commands;

use App\Enums\TenantStatus;
use App\Models\AdminUser;
use App\Models\Clinic;
use App\Services\Admin\ClinicDeletionService;
use App\Support\Tenancy\CurrentTenant;
use Illuminate\Console\Command;
use Illuminate\Http\Request;
use Throwable;

/**
 * Removes test clinics from a server (run from cPanel Terminal / SSH).
 * Only suspended clinics, only the ones named, each confirmed by typing its name.
 * Skips the web endpoint's waiting period and export; everything else is the same delete.
 */
class PurgeClinics extends Command
{
    protected $signature = 'clinic:purge
        {subdomains* : Clinic IDs (subdomains) to remove}
        {--admin= : Email of the platform admin recorded as the actor}
        {--dry-run : Show what would be removed and stop}';

    protected $description = 'Permanently remove suspended (test) clinics by clinic ID';

    public function handle(ClinicDeletionService $deletions, CurrentTenant $currentTenant): int
    {
        $currentTenant->clear();

        $admin = $this->admin();

        if (! $admin instanceof AdminUser) {
            return self::FAILURE;
        }

        $clinics = $this->clinics();

        if ($clinics === null) {
            return self::FAILURE;
        }

        foreach ($clinics as $clinic) {
            $this->printPreview($clinic, $deletions->preview($clinic));
        }

        if ($this->option('dry-run')) {
            $this->info('Dry run: nothing was deleted.');

            return self::SUCCESS;
        }

        if (! $this->input->isInteractive()) {
            $this->error('Run this command interactively: each clinic name must be typed to confirm.');

            return self::FAILURE;
        }

        $failed = false;

        foreach ($clinics as $clinic) {
            $typed = $this->ask('Type the clinic name to delete "'.$clinic->name.'"');

            if (! is_string($typed) || trim($typed) !== $clinic->name) {
                $this->warn('Name does not match. Skipped '.$clinic->subdomain.'.');
                $failed = true;

                continue;
            }

            try {
                $result = $deletions->purgeSuspended($clinic, $admin, Request::create('/', 'GET'));
            } catch (Throwable $exception) {
                $this->error('Failed '.$clinic->subdomain.': '.$exception->getMessage());
                $failed = true;

                continue;
            }

            $counts = $result['counts'];
            $this->info(sprintf(
                'Deleted %s: users deleted %d, users moved %d, members detached %d.',
                $clinic->subdomain,
                $counts['users_deleted'] ?? 0,
                $counts['users_moved'] ?? 0,
                $counts['members_detached'] ?? 0,
            ));

            foreach ($result['file_failures'] as $failure) {
                $this->warn('File cleanup failed: '.$failure);
            }
        }

        return $failed ? self::FAILURE : self::SUCCESS;
    }

    private function admin(): ?AdminUser
    {
        $email = $this->option('admin');

        if (! is_string($email) || trim($email) === '') {
            $this->error('Pass --admin=<platform admin email>.');

            return null;
        }

        $admin = AdminUser::query()
            ->whereRaw('lower(email) = ?', [strtolower(trim($email))])
            ->first();

        if (! $admin instanceof AdminUser || ! $admin->is_active) {
            $this->error('No active platform admin with that email.');

            return null;
        }

        return $admin;
    }

    /**
     * All clinics must exist and be suspended, or nothing is deleted.
     *
     * @return list<Clinic>|null
     */
    private function clinics(): ?array
    {
        /** @var array<int, string> $keys */
        $keys = (array) $this->argument('subdomains');
        $keys = array_values(array_unique(array_map(fn (string $key): string => strtolower(trim($key)), $keys)));
        $clinics = [];
        $errors = [];

        foreach ($keys as $key) {
            $clinic = Clinic::query()->whereRaw('lower(subdomain) = ?', [$key])->first();

            if (! $clinic instanceof Clinic) {
                $errors[] = 'Clinic not found: '.$key;

                continue;
            }

            if ($clinic->status !== TenantStatus::INACTIVE) {
                $errors[] = 'Clinic is not suspended: '.$clinic->subdomain.' ('.$clinic->name.'). Suspend it from the admin first.';

                continue;
            }

            $clinics[] = $clinic;
        }

        if ($errors !== []) {
            foreach ($errors as $error) {
                $this->error($error);
            }
            $this->error('Nothing was deleted.');

            return null;
        }

        return $clinics;
    }

    /**
     * @param  array{rows: array<string, int>, users_deleted: list<string>, users_moved: list<array{email: string, destination: string}>, members_detached: int}  $preview
     */
    private function printPreview(Clinic $clinic, array $preview): void
    {
        $this->newLine();
        $this->line('<options=bold>'.$clinic->name.'</> ('.$clinic->subdomain.')');
        $this->line('Rows: '.array_sum($preview['rows']));

        if ($preview['rows'] !== []) {
            $this->table(['Table', 'Rows'], collect($preview['rows'])->map(fn (int $count, string $table): array => [$table, $count])->values()->all());
        }

        $this->line('Users deleted ('.count($preview['users_deleted']).'): '.implode(', ', $preview['users_deleted']));

        foreach ($preview['users_moved'] as $moved) {
            $this->line('User moved: '.$moved['email'].' -> '.$moved['destination']);
        }

        $this->line('Members from other clinics detached: '.$preview['members_detached']);
    }
}
