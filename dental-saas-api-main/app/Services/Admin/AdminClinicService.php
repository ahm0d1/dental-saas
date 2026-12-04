<?php

namespace App\Services\Admin;

use App\Enums\ClinicModule;
use App\Enums\TenantStatus;
use App\Models\AdminUser;
use App\Models\Clinic;
use App\Models\ClinicMember;
use App\Models\User;
use App\Services\DefaultTreatmentTemplatesProvisioner;
use App\Support\Admin\ClinicHealthQuery;
use App\Support\Tenancy\CurrentTenant;
use App\Treasury\BusinessDay;
use Illuminate\Contracts\Pagination\LengthAwarePaginator;
use Illuminate\Http\Request;
use Illuminate\Support\Carbon;
use Illuminate\Support\Collection;
use Illuminate\Support\Facades\DB;

class AdminClinicService
{
    public function __construct(
        private readonly AdminAuditLogger $audit,
        private readonly CurrentTenant $currentTenant,
        private readonly DefaultTreatmentTemplatesProvisioner $defaultTreatmentTemplatesProvisioner,
    ) {}

    /**
     * @param  array{name: string, subdomain: string, locale?: string|null}  $data
     */
    public function create(array $data, AdminUser $admin, Request $request): Clinic
    {
        try {
            $clinic = DB::transaction(function () use ($data, $admin, $request): Clinic {
                $this->currentTenant->clear();

                $clinic = Clinic::query()->create([
                    'name' => $data['name'],
                    'subdomain' => $data['subdomain'],
                    'locale' => $data['locale'] ?? 'ar',
                    'status' => TenantStatus::ACTIVE,
                ]);

                $this->audit->logModel(
                    $admin,
                    'clinic.created',
                    $clinic,
                    'clinic',
                    (string) $clinic->id,
                    null,
                    [
                        'name' => $clinic->name,
                        'subdomain' => $clinic->subdomain,
                        'locale' => $clinic->locale,
                        'status' => TenantStatus::ACTIVE->value,
                    ],
                    $request,
                );

                $this->currentTenant->set($clinic->id);
                $this->defaultTreatmentTemplatesProvisioner->provision();

                return $clinic;
            });
        } finally {
            $this->currentTenant->clear();
        }

        return $this->show($clinic);
    }

    /**
     * @param  array<string, mixed>  $filters
     */
    public function paginate(array $filters): LengthAwarePaginator
    {
        $this->currentTenant->clear();

        $query = ClinicHealthQuery::withHealthCounts(Clinic::query())
            ->with(['subscriptions' => fn ($subscriptions) => $subscriptions->latest()]);

        if (! empty($filters['search'])) {
            $search = $this->like((string) $filters['search']);
            $query->where(function ($inner) use ($search): void {
                $inner->where('tenants.name', 'ilike', $search)
                    ->orWhere('tenants.subdomain', 'ilike', $search);
            });
        }

        if (! empty($filters['status'])) {
            $query->where('tenants.status', $filters['status']);
        }

        if (! empty($filters['issue'])) {
            ClinicHealthQuery::constrain($query, (string) $filters['issue']);
        }

        return $query->latest('tenants.created_at')->paginate((int) ($filters['per_page'] ?? 15));
    }

    /**
     * Aggregate clinic usage. Query builder only: these tables are tenant-scoped,
     * and an admin request has no current tenant.
     *
     * @return list<array{
     *     tenant_id: string,
     *     last_activity_at: string|null,
     *     active_users_count: int,
     *     counts_7d: array{appointments: int, patients: int, invoices: int, payments: int, patient_treatments: int},
     *     counts_30d: array{appointments: int, patients: int, invoices: int, payments: int, patient_treatments: int}
     * }>
     */
    public function usage(): array
    {
        $this->currentTenant->clear();

        $since7 = now()->subDays(7);
        $since30 = now()->subDays(30);

        $appointments = $this->createdCounts('appointments', $since7, $since30);
        $patients = $this->createdCounts('patients', $since7, $since30);
        $invoices = $this->createdCounts('invoices', $since7, $since30);
        $payments = $this->createdCounts('payments', $since7, $since30);
        $treatments = $this->createdCounts('patient_treatments', $since7, $since30);
        $activeUsers = $this->activeUsers($since30);
        $tenantIds = DB::table('tenants')->orderBy('created_at')->orderBy('id')->pluck('id')
            ->map(fn ($id): string => (string) $id)
            ->values()
            ->all();
        $lastActivity = $this->lastActivityFor($tenantIds);

        $rows = [];

        foreach ($tenantIds as $id) {
            $rows[] = [
                'tenant_id' => $id,
                'last_activity_at' => $lastActivity[$id] ?? null,
                'active_users_count' => $activeUsers[$id] ?? 0,
                'counts_7d' => [
                    'appointments' => $appointments[$id]['count_7d'] ?? 0,
                    'patients' => $patients[$id]['count_7d'] ?? 0,
                    'invoices' => $invoices[$id]['count_7d'] ?? 0,
                    'payments' => $payments[$id]['count_7d'] ?? 0,
                    'patient_treatments' => $treatments[$id]['count_7d'] ?? 0,
                ],
                'counts_30d' => [
                    'appointments' => $appointments[$id]['count_30d'] ?? 0,
                    'patients' => $patients[$id]['count_30d'] ?? 0,
                    'invoices' => $invoices[$id]['count_30d'] ?? 0,
                    'payments' => $payments[$id]['count_30d'] ?? 0,
                    'patient_treatments' => $treatments[$id]['count_30d'] ?? 0,
                ],
            ];
        }

        return $rows;
    }

    public function show(Clinic $clinic): Clinic
    {
        $this->currentTenant->clear();

        $loaded = ClinicHealthQuery::withHealthCounts(Clinic::query())
            ->with(['subscriptions' => fn ($subscriptions) => $subscriptions->latest()])
            ->whereKey($clinic->id)
            ->firstOrFail();

        $loaded->setRelation('listedOwners', $this->owners($loaded));
        $loaded->setAttribute('last_activity_at', $this->lastActivityFor([(string) $loaded->id])[(string) $loaded->id] ?? null);

        return $loaded;
    }

    /**
     * @param  array<string, mixed>  $data
     */
    public function updateSettings(Clinic $clinic, array $data, AdminUser $admin, Request $request): Clinic
    {
        return DB::transaction(function () use ($clinic, $data, $admin, $request) {
            $this->currentTenant->clear();
            // No-key lock: like BusinessDay::lockClinic, it must not stall the clinic's inserts.
            $locked = Clinic::query()->whereKey($clinic->id)->lock(BusinessDay::EXCLUSIVE_LOCK)->firstOrFail();
            $before = [
                'name' => $locked->name,
                'subdomain' => $locked->subdomain,
                'locale' => $locked->locale,
                'disabled_modules' => $locked->disabled_modules ?? [],
            ];

            if (array_key_exists('disabled_modules', $data)) {
                $data['disabled_modules'] = $this->normalizeModules($data['disabled_modules']);
            }

            $locked->update($data);

            $this->audit->logModel(
                $admin,
                'clinic.updated',
                $locked,
                'clinic',
                (string) $locked->id,
                $before,
                [
                    'name' => $locked->name,
                    'subdomain' => $locked->subdomain,
                    'locale' => $locked->locale,
                    'disabled_modules' => $locked->disabled_modules ?? [],
                ],
                $request,
            );

            return $this->show($locked);
        });
    }

    /**
     * Stored in enum order without duplicates. Nothing disabled is null: every module on.
     *
     * @param  array<int, mixed>|null  $values
     * @return list<string>|null
     */
    private function normalizeModules(?array $values): ?array
    {
        $picked = array_map('strval', $values ?? []);
        $modules = [];

        foreach (ClinicModule::cases() as $module) {
            if (in_array($module->value, $picked, true)) {
                $modules[] = $module->value;
            }
        }

        return $modules === [] ? null : $modules;
    }

    /**
     * @return array{clinic: Clinic, changed: bool}
     */
    public function suspend(Clinic $clinic, AdminUser $admin, Request $request): array
    {
        return $this->setStatus($clinic, TenantStatus::INACTIVE, 'clinic.suspended', $admin, $request);
    }

    /**
     * @return array{clinic: Clinic, changed: bool}
     */
    public function activate(Clinic $clinic, AdminUser $admin, Request $request): array
    {
        return $this->setStatus($clinic, TenantStatus::ACTIVE, 'clinic.activated', $admin, $request);
    }

    /**
     * @return array{clinic: Clinic, changed: bool}
     */
    private function setStatus(Clinic $clinic, TenantStatus $status, string $action, AdminUser $admin, Request $request): array
    {
        return DB::transaction(function () use ($clinic, $status, $action, $admin, $request) {
            $this->currentTenant->clear();
            // No-key lock: like BusinessDay::lockClinic, it must not stall the clinic's inserts.
            $locked = Clinic::query()->whereKey($clinic->id)->lock(BusinessDay::EXCLUSIVE_LOCK)->firstOrFail();
            $previous = $locked->status->value;

            if ($previous === $status->value) {
                return [
                    'clinic' => $this->show($locked),
                    'changed' => false,
                ];
            }

            $suspendedAt = $status === TenantStatus::INACTIVE ? now() : null;
            $locked->update([
                'status' => $status,
                'suspended_at' => $suspendedAt,
            ]);

            $this->audit->logModel(
                $admin,
                $action,
                $locked,
                'clinic',
                (string) $locked->id,
                ['status' => $previous],
                [
                    'status' => $status->value,
                    'suspended_at' => $suspendedAt?->toIso8601String(),
                ],
                $request,
            );

            return [
                'clinic' => $this->show($locked),
                'changed' => true,
            ];
        });
    }

    /**
     * @return Collection<int, ClinicMember>
     */
    private function owners(Clinic $clinic)
    {
        return ClinicMember::query()
            ->where('clinic_id', $clinic->id)
            ->whereHas('roles', fn ($roles) => $roles->where('name', 'owner'))
            ->with([
                'roles',
                'user' => fn ($users) => $users->withoutGlobalScope('tenant')->select(['id', 'name', 'email', 'is_active', 'tenant_id']),
            ])
            ->orderBy('created_at')
            ->limit(20)
            ->get();
    }

    /**
     * Counts include soft-deleted invoices and payments.
     *
     * @return array<string, array{count_7d: int, count_30d: int}>
     */
    private function createdCounts(string $table, Carbon $since7, Carbon $since30): array
    {
        $rows = DB::table($table)
            ->select('tenant_id')
            ->selectRaw('sum(case when created_at >= ? then 1 else 0 end) as count_7d', [$since7])
            ->selectRaw('sum(case when created_at >= ? then 1 else 0 end) as count_30d', [$since30])
            ->groupBy('tenant_id')
            ->get();

        $counts = [];

        foreach ($rows as $row) {
            $counts[(string) $row->tenant_id] = [
                'count_7d' => (int) $row->count_7d,
                'count_30d' => (int) $row->count_30d,
            ];
        }

        return $counts;
    }

    /**
     * The one definition of "last activity" for a clinic: the latest token use by
     * users whose home clinic it is, the latest appointment update, and the newest
     * patient, invoice, payment or treatment row (soft-deleted rows included).
     *
     * @param  list<string>  $tenantIds
     * @return array<string, string|null>
     */
    private function lastActivityFor(array $tenantIds): array
    {
        if ($tenantIds === []) {
            return [];
        }

        $sources = [
            $this->maxByTenant('appointments', 'updated_at', $tenantIds),
            $this->maxByTenant('patients', 'created_at', $tenantIds),
            $this->maxByTenant('invoices', 'created_at', $tenantIds),
            $this->maxByTenant('payments', 'created_at', $tenantIds),
            $this->maxByTenant('patient_treatments', 'created_at', $tenantIds),
        ];

        $tokens = [];
        $tokenRows = DB::table('personal_access_tokens')
            ->join('users', function ($join): void {
                $join->on('users.id', '=', 'personal_access_tokens.tokenable_id')
                    ->where('personal_access_tokens.tokenable_type', '=', User::class);
            })
            ->whereIn('users.tenant_id', $tenantIds)
            ->select('users.tenant_id')
            ->selectRaw('max(personal_access_tokens.last_used_at) as last_at')
            ->groupBy('users.tenant_id')
            ->get();

        foreach ($tokenRows as $row) {
            if ($row->last_at !== null) {
                $tokens[(string) $row->tenant_id] = (string) $row->last_at;
            }
        }

        $sources[] = $tokens;
        $latest = [];

        foreach ($tenantIds as $id) {
            $latest[$id] = $this->latestAt(array_map(fn (array $source): ?string => $source[$id] ?? null, $sources));
        }

        return $latest;
    }

    /**
     * @param  list<string>  $tenantIds
     * @return array<string, string>
     */
    private function maxByTenant(string $table, string $column, array $tenantIds): array
    {
        $values = [];

        $rows = DB::table($table)
            ->whereIn('tenant_id', $tenantIds)
            ->select('tenant_id')
            ->selectRaw('max('.$column.') as last_at')
            ->groupBy('tenant_id')
            ->get();

        foreach ($rows as $row) {
            if ($row->last_at !== null) {
                $values[(string) $row->tenant_id] = (string) $row->last_at;
            }
        }

        return $values;
    }

    /**
     * Members with an active membership and account who used a token in the last 30 days.
     * Token use is per user, so a member is counted in every clinic they belong to.
     *
     * @return array<string, int>
     */
    private function activeUsers(Carbon $since30): array
    {
        $activeUsers = [];

        $activeRows = DB::table('clinic_members')
            ->join('users', 'users.id', '=', 'clinic_members.user_id')
            ->where('clinic_members.is_active', true)
            ->where('users.is_active', true)
            ->whereExists(function ($query) use ($since30): void {
                $query->selectRaw('1')
                    ->from('personal_access_tokens')
                    ->whereColumn('personal_access_tokens.tokenable_id', 'clinic_members.user_id')
                    ->where('personal_access_tokens.tokenable_type', User::class)
                    ->where('personal_access_tokens.last_used_at', '>=', $since30);
            })
            ->select('clinic_members.clinic_id as tenant_id')
            ->selectRaw('count(distinct clinic_members.user_id) as active_users_count')
            ->groupBy('clinic_members.clinic_id')
            ->get();

        foreach ($activeRows as $row) {
            $activeUsers[(string) $row->tenant_id] = (int) $row->active_users_count;
        }

        return $activeUsers;
    }

    /**
     * @param  list<string|null>  $timestamps
     */
    private function latestAt(array $timestamps): ?string
    {
        $latest = null;

        foreach ($timestamps as $timestamp) {
            if ($timestamp === null || $timestamp === '') {
                continue;
            }

            $parsed = Carbon::parse($timestamp);

            if ($latest === null || $parsed->gt($latest)) {
                $latest = $parsed;
            }
        }

        return $latest?->toIso8601String();
    }

    private function like(string $value): string
    {
        $escaped = str_replace(['%', '_'], '', $value);

        return '%'.$escaped.'%';
    }
}
