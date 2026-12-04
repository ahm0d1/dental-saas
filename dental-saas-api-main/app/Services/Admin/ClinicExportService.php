<?php

namespace App\Services\Admin;

use App\Models\AdminUser;
use App\Models\Clinic;
use App\Support\MediaStorage;
use Illuminate\Database\Query\Builder;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\DB;
use Symfony\Component\HttpFoundation\StreamedResponse;

class ClinicExportService
{
    private const CHUNK = 500;

    /**
     * Keys that must never appear in the download, including inside audit JSON.
     *
     * @var list<string>
     */
    private const SECRET_KEYS = [
        'password',
        'password_hash',
        'remember_token',
        'token',
        'access_token',
        'secret',
        'authorization',
        'token_hash',
        'session_token_hash',
    ];

    /**
     * Tables with a tenant_id that are deliberately left out of the download.
     * Every other tenant_id table must be in sources(): a test fails when one is in neither.
     *
     * @var array<string, string> table => why it is left out
     */
    public const EXCLUDED_TABLES = [
        'appointment_holds' => 'Slot holds that expire within minutes; each carries a session token hash.',
        'booking_manage_tokens' => 'Hashes of the manage links sent to patients: credentials, not records.',
        'idempotency_keys' => 'Replay cache of API responses.',
        'abuse_events' => 'Security log of the public booking portal (IP addresses), kept by the platform.',
        'admin_audit_logs' => 'Platform admin actions, owned by the platform.',
    ];

    /**
     * Users columns in the download. A new users column stays out until it is added here
     * or to USER_HIDDEN_COLUMNS: a test fails while it is in neither.
     *
     * @var list<string>
     */
    public const USER_COLUMNS = [
        'id',
        'tenant_id',
        'name',
        'email',
        'phone',
        'role',
        'locale',
        'is_active',
        'email_verified_at',
        'working_days',
        'avatar_url',
        'public_id',
        'accepts_online_booking',
        'created_at',
        'updated_at',
    ];

    /**
     * @var list<string>
     */
    public const USER_HIDDEN_COLUMNS = [
        'password_hash',
        'remember_token',
    ];

    private int $pendingBytes = 0;

    public function __construct(private readonly AdminAuditLogger $audit) {}

    public function download(Clinic $clinic, AdminUser $admin, Request $request): StreamedResponse
    {
        $exportedAt = now();
        $counts = $this->counts($clinic);

        $filename = sprintf(
            'clinic-%s-%s.json',
            $this->filenameSubdomain((string) $clinic->subdomain),
            $exportedAt->format('Y-m-d-His'),
        );

        $response = response()->streamDownload(function () use ($clinic, $admin, $exportedAt, $counts, $request): void {
            $this->pendingBytes = 0;
            $this->write($clinic, (string) $admin->id, $exportedAt->toIso8601String(), $counts);
            $this->flushOutput(true);

            if (connection_aborted() !== 0) {
                return;
            }

            $this->audit->log(
                $admin,
                'clinic.exported',
                'clinic',
                (string) $clinic->id,
                (string) $clinic->id,
                null,
                ['counts' => $counts],
                $request,
            );
        }, $filename, [
            'Content-Type' => 'application/json',
        ]);

        $response->headers->set('Content-Disposition', 'attachment; filename="'.$filename.'"');

        return $response;
    }

    /**
     * @return array<string, int>
     */
    private function counts(Clinic $clinic): array
    {
        $counts = [];

        foreach ($this->sources((string) $clinic->id) as $source) {
            $counts[$source['table']] = (int) (clone $source['query'])->count();
        }

        return $counts;
    }

    /**
     * @param  array<string, int>  $counts
     */
    private function write(Clinic $clinic, string $adminId, string $exportedAt, array $counts): void
    {
        $clinicId = (string) $clinic->id;

        $this->emit('{"meta":');
        $this->emit($this->encode([
            'clinic_id' => $clinicId,
            'name' => $clinic->name,
            'subdomain' => $clinic->subdomain,
            'exported_at' => $exportedAt,
            'exported_by' => $adminId,
            'app_version' => (string) config('app.version', 'unversioned'),
            'schema_date' => $this->schemaDate(),
            'counts' => $counts,
        ]));
        $this->emit(',"tables":{');

        $first = true;
        foreach ($this->sources($clinicId) as $source) {
            if (! $first) {
                $this->emit(',');
            }
            $first = false;
            $this->emit($this->encode($source['table']).':[');
            $rowFirst = true;
            $this->eachChunk($source['query'], $source['key'], function (object $row) use (&$rowFirst): void {
                if (! $rowFirst) {
                    $this->emit(',');
                }
                $rowFirst = false;
                $this->emit($this->encode($this->exportRow($row)));
            });
            $this->emit(']');
        }

        $this->emit('},"files":[');
        $this->writeFiles($clinicId);
        $this->emit(']}');
    }

    private function encode(mixed $value): string
    {
        return json_encode(
            $value,
            JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES | JSON_INVALID_UTF8_SUBSTITUTE | JSON_THROW_ON_ERROR,
        );
    }

    private function writeFiles(string $clinicId): void
    {
        $first = true;
        $emit = function (array $file) use (&$first): void {
            if (! $first) {
                $this->emit(',');
            }
            $first = false;
            $this->emit($this->encode($file));
        };

        $tenant = DB::table('tenants')
            ->where('id', $clinicId)
            ->first(['id', 'logo_path', 'prescription_letterhead_path']);

        if ($tenant !== null && $this->filled($tenant->logo_path)) {
            $emit([
                'disk' => 'public',
                'path' => (string) $tenant->logo_path,
                'table' => 'tenants',
                'row_id' => (string) $tenant->id,
            ]);
        }

        if ($tenant !== null && $this->filled($tenant->prescription_letterhead_path)) {
            $emit([
                'disk' => MediaStorage::DISK,
                'path' => (string) $tenant->prescription_letterhead_path,
                'table' => 'tenants',
                'row_id' => (string) $tenant->id,
            ]);
        }

        $this->eachChunk(
            DB::table('xray_attachments')->where('tenant_id', $clinicId)->select(['id', 'file_url']),
            'uuid',
            function (object $row) use ($emit): void {
                if ($this->filled($row->file_url)) {
                    $emit([
                        'disk' => MediaStorage::DISK,
                        'path' => (string) $row->file_url,
                        'table' => 'xray_attachments',
                        'row_id' => (string) $row->id,
                    ]);
                }
            },
        );

        $this->eachChunk(
            DB::table('prescriptions')->where('tenant_id', $clinicId)->select(['id', 'image_path']),
            'uuid',
            function (object $row) use ($emit): void {
                if ($this->filled($row->image_path)) {
                    $emit([
                        'disk' => MediaStorage::DISK,
                        'path' => (string) $row->image_path,
                        'table' => 'prescriptions',
                        'row_id' => (string) $row->id,
                    ]);
                }
            },
        );

        $this->eachChunk(
            $this->userQuery($clinicId, ['id', 'avatar_url']),
            'uuid',
            function (object $row) use ($emit): void {
                $path = $this->avatarKey(is_string($row->avatar_url) ? $row->avatar_url : null);
                if ($path === null) {
                    return;
                }
                $emit([
                    'disk' => 'avatars',
                    'path' => $path,
                    'table' => 'users',
                    'row_id' => (string) $row->id,
                ]);
            },
        );
    }

    /**
     * @return list<string>
     */
    public function exportedTables(): array
    {
        return array_column($this->sources('00000000-0000-0000-0000-000000000000'), 'table');
    }

    /**
     * @return list<array{table: string, query: Builder, key: 'uuid'|'int'|'pivot'}>
     */
    private function sources(string $clinicId): array
    {
        $tenant = fn (string $table): Builder => DB::table($table)->where('tenant_id', $clinicId);

        $members = DB::table('clinic_members')->where('clinic_id', $clinicId);

        return [
            ['table' => 'tenants', 'query' => DB::table('tenants')->where('id', $clinicId), 'key' => 'uuid'],
            ['table' => 'subscriptions', 'query' => $tenant('subscriptions'), 'key' => 'uuid'],
            ['table' => 'users', 'query' => $this->userQuery($clinicId), 'key' => 'uuid'],
            ['table' => 'clinic_members', 'query' => $members, 'key' => 'uuid'],
            ['table' => 'clinic_member_role', 'query' => $this->memberRoleQuery($clinicId), 'key' => 'pivot'],
            ['table' => 'clinic_role_permissions', 'query' => $tenant('clinic_role_permissions'), 'key' => 'int'],
            ['table' => 'clinic_booking_settings', 'query' => $tenant('clinic_booking_settings'), 'key' => 'uuid'],
            ['table' => 'clinic_booking_slug_history', 'query' => $tenant('clinic_booking_slug_history'), 'key' => 'uuid'],
            ['table' => 'clinic_visit_types', 'query' => $tenant('clinic_visit_types'), 'key' => 'uuid'],
            ['table' => 'clinic_breaks', 'query' => $tenant('clinic_breaks'), 'key' => 'uuid'],
            ['table' => 'clinic_closures', 'query' => $tenant('clinic_closures'), 'key' => 'uuid'],
            ['table' => 'patients', 'query' => $tenant('patients'), 'key' => 'uuid'],
            ['table' => 'appointments', 'query' => $tenant('appointments'), 'key' => 'uuid'],
            ['table' => 'reschedule_requests', 'query' => $tenant('reschedule_requests'), 'key' => 'uuid'],
            ['table' => 'booking_consents', 'query' => $tenant('booking_consents'), 'key' => 'uuid'],
            ['table' => 'tooth_records', 'query' => $tenant('tooth_records'), 'key' => 'uuid'],
            ['table' => 'treatment_templates', 'query' => $tenant('treatment_templates'), 'key' => 'uuid'],
            ['table' => 'treatment_plans', 'query' => $tenant('treatment_plans'), 'key' => 'uuid'],
            ['table' => 'patient_treatments', 'query' => $tenant('patient_treatments'), 'key' => 'uuid'],
            ['table' => 'patient_treatment_teeth', 'query' => $tenant('patient_treatment_teeth'), 'key' => 'uuid'],
            ['table' => 'treatment_sessions', 'query' => $tenant('treatment_sessions'), 'key' => 'uuid'],
            ['table' => 'invoices', 'query' => $tenant('invoices'), 'key' => 'uuid'],
            ['table' => 'invoice_items', 'query' => $tenant('invoice_items'), 'key' => 'uuid'],
            ['table' => 'payments', 'query' => $tenant('payments'), 'key' => 'uuid'],
            ['table' => 'refunds', 'query' => $tenant('refunds'), 'key' => 'uuid'],
            ['table' => 'expenses', 'query' => $tenant('expenses'), 'key' => 'uuid'],
            ['table' => 'inventory_items', 'query' => $tenant('inventory_items'), 'key' => 'uuid'],
            ['table' => 'inventory_transactions', 'query' => $tenant('inventory_transactions'), 'key' => 'uuid'],
            ['table' => 'xray_attachments', 'query' => $tenant('xray_attachments'), 'key' => 'uuid'],
            ['table' => 'medicines', 'query' => $tenant('medicines'), 'key' => 'uuid'],
            ['table' => 'prescriptions', 'query' => $tenant('prescriptions'), 'key' => 'uuid'],
            ['table' => 'prescription_items', 'query' => $tenant('prescription_items'), 'key' => 'uuid'],
            ['table' => 'labs', 'query' => $tenant('labs'), 'key' => 'uuid'],
            ['table' => 'lab_works', 'query' => $tenant('lab_works'), 'key' => 'uuid'],
            ['table' => 'lab_work_types', 'query' => $tenant('lab_work_types'), 'key' => 'uuid'],
            ['table' => 'tooth_notes', 'query' => $tenant('tooth_notes'), 'key' => 'uuid'],
            ['table' => 'waitlist_entries', 'query' => $tenant('waitlist_entries'), 'key' => 'uuid'],
            ['table' => 'cash_movements', 'query' => $tenant('cash_movements'), 'key' => 'uuid'],
            ['table' => 'cash_closings', 'query' => $tenant('cash_closings'), 'key' => 'uuid'],
            ['table' => 'cash_closing_revisions', 'query' => $tenant('cash_closing_revisions'), 'key' => 'uuid'],
            ['table' => 'cash_handovers', 'query' => $tenant('cash_handovers'), 'key' => 'uuid'],
            ['table' => 'audit_logs', 'query' => $tenant('audit_logs'), 'key' => 'uuid'],
            ['table' => 'audit_events', 'query' => $tenant('audit_events'), 'key' => 'uuid'],
            ['table' => 'staff_notifications', 'query' => $tenant('staff_notifications'), 'key' => 'uuid'],
            ['table' => 'whatsapp_accounts', 'query' => $tenant('whatsapp_accounts'), 'key' => 'uuid'],
            ['table' => 'whatsapp_messages', 'query' => $tenant('whatsapp_messages'), 'key' => 'uuid'],
        ];
    }

    /**
     * Home-clinic users plus anyone who holds a membership here.
     * Only USER_COLUMNS are selected, so a new column is never exported by accident.
     *
     * @param  list<string>|null  $columns
     */
    private function userQuery(string $clinicId, ?array $columns = null): Builder
    {
        $query = DB::table('users')->where(function (Builder $inner) use ($clinicId): void {
            $inner->where('users.tenant_id', $clinicId)
                ->orWhereIn('users.id', function (Builder $members) use ($clinicId): void {
                    $members->select('user_id')
                        ->from('clinic_members')
                        ->where('clinic_id', $clinicId);
                });
        });

        return $query->select($columns ?? self::USER_COLUMNS);
    }

    private function memberRoleQuery(string $clinicId): Builder
    {
        return DB::table('clinic_member_role')->whereIn('clinic_member_id', function (Builder $members) use ($clinicId): void {
            $members->select('id')
                ->from('clinic_members')
                ->where('clinic_id', $clinicId);
        });
    }

    /**
     * @param  'uuid'|'int'|'pivot'  $key
     * @param  callable(object): void  $callback
     */
    private function eachChunk(Builder $query, string $key, callable $callback): void
    {
        if ($key === 'pivot') {
            $this->eachPivot($query, $callback);

            return;
        }

        $lastId = null;

        do {
            $page = (clone $query)->orderBy('id')->limit(self::CHUNK);

            if ($lastId !== null) {
                // uuid columns reject a text binding (`uuid > varchar`).
                if ($key === 'uuid') {
                    $page->whereRaw('id > cast(? as uuid)', [$lastId]);
                } else {
                    $page->where('id', '>', $lastId);
                }
            }

            $rows = $page->get();

            foreach ($rows as $row) {
                $callback($row);
                $lastId = (string) $row->id;
            }
        } while ($rows->count() === self::CHUNK);
    }

    /**
     * @param  callable(object): void  $callback
     */
    private function eachPivot(Builder $query, callable $callback): void
    {
        $lastMemberId = null;
        $lastRoleId = null;

        do {
            $page = (clone $query)
                ->orderBy('clinic_member_id')
                ->orderBy('role_id')
                ->limit(self::CHUNK);

            if ($lastMemberId !== null && $lastRoleId !== null) {
                $page->where(function (Builder $inner) use ($lastMemberId, $lastRoleId): void {
                    $inner->whereRaw('clinic_member_id > cast(? as uuid)', [$lastMemberId])
                        ->orWhere(function (Builder $same) use ($lastMemberId, $lastRoleId): void {
                            $same->whereRaw('clinic_member_id = cast(? as uuid)', [$lastMemberId])
                                ->where('role_id', '>', $lastRoleId);
                        });
                });
            }

            $rows = $page->get();

            foreach ($rows as $row) {
                $callback($row);
                $lastMemberId = (string) $row->clinic_member_id;
                $lastRoleId = $row->role_id;
            }
        } while ($rows->count() === self::CHUNK);
    }

    /**
     * @return array<string, mixed>
     */
    private function exportRow(object $row): array
    {
        $payload = [];

        foreach (get_object_vars($row) as $key => $value) {
            if (in_array(strtolower((string) $key), self::SECRET_KEYS, true)) {
                continue;
            }

            $payload[$key] = $this->normalizeValue($value);
        }

        return $payload;
    }

    private function normalizeValue(mixed $value): mixed
    {
        if (! is_string($value)) {
            return $value;
        }

        $decoded = $this->decodeJsonContainer($value);

        return $decoded === null ? $value : $this->redact($decoded);
    }

    /**
     * @return array<mixed>|null
     */
    private function decodeJsonContainer(string $value): ?array
    {
        if ($value === '' || ($value[0] !== '{' && $value[0] !== '[')) {
            return null;
        }

        $decoded = json_decode($value, true);

        return is_array($decoded) ? $decoded : null;
    }

    /**
     * @param  array<mixed>  $values
     * @return array<mixed>
     */
    private function redact(array $values): array
    {
        $clean = [];

        foreach ($values as $key => $value) {
            if (is_string($key) && in_array(strtolower($key), self::SECRET_KEYS, true)) {
                continue;
            }

            if (is_array($value)) {
                $clean[$key] = $this->redact($value);

                continue;
            }

            $clean[$key] = is_string($value) ? $this->normalizeValue($value) : $value;
        }

        return $clean;
    }

    private function avatarKey(?string $stored): ?string
    {
        return MediaStorage::keyOn('avatars', $stored);
    }

    private function filled(mixed $value): bool
    {
        return is_string($value) && $value !== '';
    }

    private function schemaDate(): string
    {
        $latest = '';

        foreach (glob(database_path('migrations/*.php')) ?: [] as $path) {
            $name = basename($path);
            if ($name > $latest) {
                $latest = $name;
            }
        }

        if (preg_match('/^(\d{4})_(\d{2})_(\d{2})/', $latest, $match) === 1) {
            return $match[1].'-'.$match[2].'-'.$match[3];
        }

        return 'unknown';
    }

    private function filenameSubdomain(string $subdomain): string
    {
        $safe = preg_replace('/[^A-Za-z0-9_-]/', '', $subdomain);

        return is_string($safe) && $safe !== '' ? $safe : 'clinic';
    }

    private function emit(string $chunk): void
    {
        echo $chunk;

        $this->pendingBytes += strlen($chunk);

        if ($this->pendingBytes >= 65536) {
            $this->flushOutput(false);
        }
    }

    private function flushOutput(bool $force): void
    {
        if (! $force && $this->pendingBytes < 65536) {
            return;
        }

        $this->pendingBytes = 0;

        if (app()->runningUnitTests()) {
            return;
        }

        if (ob_get_level() > 0) {
            ob_flush();
        }

        flush();
    }
}
