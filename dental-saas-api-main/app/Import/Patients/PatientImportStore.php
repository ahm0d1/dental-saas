<?php

declare(strict_types=1);

namespace App\Import\Patients;

use App\Import\ImportFailure;
use App\Import\ImportLimits;
use Illuminate\Support\Str;

/**
 * Short-lived preview files. Names are server UUIDs. The client file name is never a path.
 * Files live under storage/app, outside the public web root, and are removed on confirm, cancel, or expiry.
 */
final class PatientImportStore
{
    public function put(string $userId, string $tenantId, string $bytes, string $displayName, string $sha256, string $dateOrder): string
    {
        $this->sweep();
        $id = (string) Str::uuid();
        $this->write($id.'.bin', $bytes);
        $this->write($id.'.json', (string) json_encode([
            'user_id' => $userId,
            'tenant_id' => $tenantId,
            'sha256' => $sha256,
            'display_name' => $displayName,
            'date_order' => $dateOrder,
            'created_at' => time(),
        ], JSON_THROW_ON_ERROR));

        return $id;
    }

    /**
     * @return array{bytes: string, meta: array{user_id: string, tenant_id: string, sha256: string, display_name: string, date_order: string, created_at: int}}
     */
    public function read(string $id, string $userId, string $tenantId): array
    {
        $this->sweep();
        $meta = $this->meta($id, $userId, $tenantId);
        $bytes = $this->contents($this->path($id.'.bin'));

        if ($bytes === null) {
            throw new ImportFailure('job_not_found', status: 404);
        }

        return ['bytes' => $bytes, 'meta' => $meta];
    }

    public function rememberDateOrder(string $id, string $userId, string $tenantId, string $dateOrder): void
    {
        $meta = $this->meta($id, $userId, $tenantId);
        $meta['date_order'] = $dateOrder;
        $this->write($id.'.json', (string) json_encode($meta, JSON_THROW_ON_ERROR));
    }

    public function delete(string $id): void
    {
        if (! $this->isUuid($id)) {
            return;
        }

        $this->unlink($id.'.bin');
        $this->unlink($id.'.json');
    }

    public function saveReport(string $id, string $userId, string $tenantId, string $bytes): void
    {
        if (! $this->isUuid($id)) {
            throw new ImportFailure('job_not_found', status: 404);
        }

        $this->write($id.'.report.xlsx', $bytes);
        $this->write($id.'.report.json', (string) json_encode([
            'user_id' => $userId,
            'tenant_id' => $tenantId,
            'created_at' => time(),
        ], JSON_THROW_ON_ERROR));
    }

    public function readReport(string $id, string $userId, string $tenantId): string
    {
        $this->sweep();

        if (! $this->isUuid($id)) {
            throw new ImportFailure('job_not_found', status: 404);
        }

        $meta = json_decode((string) $this->contents($this->path($id.'.report.json')), true);

        if (! is_array($meta) || ($meta['user_id'] ?? null) !== $userId || ($meta['tenant_id'] ?? null) !== $tenantId) {
            throw new ImportFailure('job_not_found', status: 404);
        }

        $bytes = $this->contents($this->path($id.'.report.xlsx'));

        if ($bytes === null || $bytes === '') {
            throw new ImportFailure('job_not_found', status: 404);
        }

        return $bytes;
    }

    public function sweep(): void
    {
        $directory = $this->directory();
        $ttl = ImportLimits::fromConfig()->jobTtlSeconds;
        $cutoff = time() - $ttl;

        foreach (scandir($directory) ?: [] as $name) {
            if (! preg_match('/^([0-9a-f-]{36})\.(json|bin|report\.json|report\.xlsx)$/i', $name, $match)) {
                continue;
            }

            $path = $directory.DIRECTORY_SEPARATOR.$name;

            if (! is_file($path) || filemtime($path) === false || filemtime($path) >= $cutoff) {
                continue;
            }

            $this->unlink($match[1].'.bin');
            $this->unlink($match[1].'.json');
            $this->unlink($match[1].'.report.xlsx');
            $this->unlink($match[1].'.report.json');
        }
    }

    /**
     * @return array{user_id: string, tenant_id: string, sha256: string, display_name: string, date_order: string, created_at: int}
     */
    private function meta(string $id, string $userId, string $tenantId): array
    {
        if (! $this->isUuid($id)) {
            throw new ImportFailure('job_not_found', status: 404);
        }

        $decoded = json_decode((string) $this->contents($this->path($id.'.json')), true);

        if (
            ! is_array($decoded)
            || ($decoded['user_id'] ?? null) !== $userId
            || ($decoded['tenant_id'] ?? null) !== $tenantId
        ) {
            throw new ImportFailure('job_not_found', status: 404);
        }

        $created = (int) ($decoded['created_at'] ?? 0);

        if ($created < 1 || $created < time() - ImportLimits::fromConfig()->jobTtlSeconds) {
            $this->delete($id);
            throw new ImportFailure('job_expired', status: 404);
        }

        return [
            'user_id' => $userId,
            'tenant_id' => $tenantId,
            'sha256' => (string) ($decoded['sha256'] ?? ''),
            'display_name' => (string) ($decoded['display_name'] ?? 'upload.xlsx'),
            'date_order' => (string) ($decoded['date_order'] ?? 'DMY'),
            'created_at' => $created,
        ];
    }

    private function write(string $name, string $bytes): void
    {
        $path = $this->path($name);
        $written = file_put_contents($path, $bytes, LOCK_EX);

        if ($written === false) {
            throw new ImportFailure('import_failed');
        }

        @chmod($path, 0600);
    }

    private function contents(string $path): ?string
    {
        if (! is_file($path)) {
            return null;
        }

        $bytes = file_get_contents($path);

        return $bytes === false ? null : $bytes;
    }

    private function unlink(string $name): void
    {
        $path = $this->path($name);

        if (is_file($path)) {
            @unlink($path);
        }
    }

    private function path(string $name): string
    {
        return $this->directory().DIRECTORY_SEPARATOR.$name;
    }

    private function directory(): string
    {
        $directory = storage_path('app/patient-imports');

        if (! is_dir($directory) && ! mkdir($directory, 0700, true) && ! is_dir($directory)) {
            throw new ImportFailure('import_failed');
        }

        return $directory;
    }

    private function isUuid(string $id): bool
    {
        return preg_match('/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i', $id) === 1;
    }
}
