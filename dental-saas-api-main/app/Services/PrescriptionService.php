<?php

namespace App\Services;

use App\Enums\AuditAction;
use App\Models\AuditLog;
use App\Models\Medicine;
use App\Models\Patient;
use App\Models\Prescription;
use App\Models\PrescriptionItem;
use App\Models\Tenant;
use App\Models\User;
use App\Support\MediaStorage;
use Illuminate\Contracts\Pagination\LengthAwarePaginator;
use Illuminate\Http\UploadedFile;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Log;
use Illuminate\Support\Facades\Storage;
use Illuminate\Support\Str;
use Illuminate\Validation\ValidationException;
use Throwable;

class PrescriptionService
{
    public function list(Patient $patient, int $perPage): LengthAwarePaginator
    {
        return $patient->prescriptions()
            ->with(['items', 'doctor'])
            ->latest()
            ->paginate($perPage);
    }

    /**
     * @param  array<string, mixed>  $data
     */
    public function create(Patient $patient, User $doctor, array $data): Prescription
    {
        return DB::transaction(function () use ($patient, $doctor, $data): Prescription {
            $prescription = Prescription::query()->create([
                'patient_id' => $patient->id,
                'doctor_id' => $doctor->id,
                'appointment_id' => $this->nullableString($data['appointment_id'] ?? null),
                'notes' => $this->blankToNull($data['notes'] ?? null),
            ]);

            $this->createItems($prescription, $data['items'] ?? []);

            return $this->present($prescription);
        });
    }

    /**
     * @param  array<string, mixed>  $data
     */
    public function update(Prescription $prescription, User $actor, array $data): Prescription
    {
        return DB::transaction(function () use ($prescription, $actor, $data): Prescription {
            $previousItems = $this->itemSnapshot($prescription);

            $changes = [];

            if (array_key_exists('appointment_id', $data)) {
                $changes['appointment_id'] = $this->nullableString($data['appointment_id']);
            }

            if (array_key_exists('notes', $data)) {
                $changes['notes'] = $this->blankToNull($data['notes']);
            }

            if ($changes !== []) {
                $prescription->update($changes);
            }

            $prescription->items()->delete();
            $this->createItems($prescription, $data['items'] ?? []);

            AuditLog::query()->create([
                'user_id' => $actor->id,
                'action' => AuditAction::UPDATED,
                'auditable_type' => $prescription->getMorphClass(),
                'auditable_id' => $prescription->id,
                'old_values' => ['items' => $previousItems],
                'new_values' => ['items' => $this->itemSnapshot($prescription)],
            ]);

            return $this->present($prescription);
        });
    }

    public function delete(Prescription $prescription): void
    {
        $path = $prescription->image_path;
        $prescription->delete();

        if (is_string($path) && $path !== '') {
            $this->deleteStoredObject($path);
        }
    }

    public function storeImage(Prescription $prescription, UploadedFile $file): Prescription
    {
        $path = sprintf(
            'prescriptions/%s/%s/%s.png',
            $prescription->tenant_id,
            $prescription->patient_id,
            Str::uuid(),
        );

        $this->putFile($path, $file, 'image/png');
        $previous = $prescription->image_path;

        try {
            $prescription->update(['image_path' => $path]);
        } catch (Throwable $exception) {
            $this->deleteStoredObject($path);

            throw $exception;
        }

        if (is_string($previous) && $previous !== '' && $previous !== $path) {
            $this->deleteStoredObject($previous);
        }

        return $this->present($prescription);
    }

    /**
     * @param  array<string, mixed>  $layout
     * @return array{temporary_url: string|null, layout: array<string, mixed>|null}
     */
    public function updateLetterhead(Tenant $tenant, ?UploadedFile $file, array $layout): array
    {
        if ($file instanceof UploadedFile) {
            $mime = $file->getMimeType() ?: $file->getClientMimeType();
            $extension = $mime === 'image/png' ? 'png' : 'jpg';
            $path = sprintf(
                'prescription-letterheads/%s/%s.%s',
                $tenant->id,
                Str::uuid(),
                $extension,
            );

            $this->putFile($path, $file, $extension === 'png' ? 'image/png' : 'image/jpeg');
            $previous = $tenant->prescription_letterhead_path;

            try {
                $tenant->update([
                    'prescription_letterhead_path' => $path,
                    'prescription_layout' => $this->layoutValues($layout),
                ]);
            } catch (Throwable $exception) {
                $this->deleteStoredObject($path);

                throw $exception;
            }

            if (is_string($previous) && $previous !== '' && $previous !== $path) {
                $this->deleteStoredObject($previous);
            }

            return $this->letterhead($tenant->refresh());
        }

        $tenant->update([
            'prescription_layout' => $this->layoutValues($layout),
        ]);

        return $this->letterhead($tenant->refresh());
    }

    /**
     * @return array{temporary_url: string|null, layout: array<string, mixed>|null}
     */
    public function letterhead(Tenant $tenant): array
    {
        return [
            'temporary_url' => $this->temporaryUrl($tenant->prescription_letterhead_path),
            'layout' => $tenant->prescription_layout,
        ];
    }

    /**
     * @param  array<int, mixed>  $items
     */
    private function createItems(Prescription $prescription, array $items): void
    {
        foreach (array_values($items) as $index => $item) {
            if (! is_array($item)) {
                throw ValidationException::withMessages([
                    'items' => ['Each item must be an object.'],
                ]);
            }

            $name = trim((string) ($item['name'] ?? ''));

            if ($name === '') {
                throw ValidationException::withMessages([
                    'items.'.$index.'.name' => ['The name field is required.'],
                ]);
            }

            $medicineId = $this->nullableString($item['medicine_id'] ?? null);

            if ($medicineId !== null && ! Medicine::query()->whereKey($medicineId)->exists()) {
                throw ValidationException::withMessages([
                    'items.'.$index.'.medicine_id' => ['The selected medicine is invalid.'],
                ]);
            }

            $prescription->items()->create([
                'medicine_id' => $medicineId,
                'name' => $name,
                'dose' => $this->blankToNull($item['dose'] ?? null),
                'frequency' => $this->blankToNull($item['frequency'] ?? null),
                'duration' => $this->blankToNull($item['duration'] ?? null),
                'instructions' => $this->blankToNull($item['instructions'] ?? null),
                'sort_order' => $index,
            ]);
        }
    }

    /**
     * @return list<array{
     *     medicine_id: string|null,
     *     name: string,
     *     dose: string|null,
     *     frequency: string|null,
     *     duration: string|null,
     *     instructions: string|null,
     *     sort_order: int
     * }>
     */
    private function itemSnapshot(Prescription $prescription): array
    {
        return $prescription->items()->get()->map(function (PrescriptionItem $item): array {
            return [
                'medicine_id' => $item->medicine_id,
                'name' => $item->name,
                'dose' => $item->dose,
                'frequency' => $item->frequency,
                'duration' => $item->duration,
                'instructions' => $item->instructions,
                'sort_order' => $item->sort_order,
            ];
        })->all();
    }

    private function present(Prescription $prescription): Prescription
    {
        return $prescription->load(['items', 'doctor']);
    }

    /**
     * @param  array<string, mixed>  $layout
     * @return array{
     *     top: int|float,
     *     left: int|float,
     *     width: int|float,
     *     height: int|float,
     *     name?: array{top: int|float, left: int|float, width: int|float},
     *     date?: array{top: int|float, left: int|float, width: int|float}
     * }
     */
    private function layoutValues(array $layout): array
    {
        $values = [
            'top' => $this->layoutNumber($layout['top'] ?? 0),
            'left' => $this->layoutNumber($layout['left'] ?? 0),
            'width' => $this->layoutNumber($layout['width'] ?? 0),
            'height' => $this->layoutNumber($layout['height'] ?? 0),
        ];

        foreach (['name', 'date'] as $slot) {
            $stored = $this->slotValues($layout[$slot] ?? null);
            if ($stored !== null) {
                $values[$slot] = $stored;
            }
        }

        return $values;
    }

    /**
     * @return array{top: int|float, left: int|float, width: int|float}|null
     */
    private function slotValues(mixed $slot): ?array
    {
        if (! is_array($slot)) {
            return null;
        }

        return [
            'top' => $this->layoutNumber($slot['top'] ?? 0),
            'left' => $this->layoutNumber($slot['left'] ?? 0),
            'width' => $this->layoutNumber($slot['width'] ?? 0),
        ];
    }

    private function layoutNumber(mixed $value): int|float
    {
        $number = (float) $value;

        if (abs($number - round($number)) < 0.00001) {
            return (int) round($number);
        }

        return $number;
    }

    private function putFile(string $path, UploadedFile $file, string $contentType): void
    {
        Storage::disk(MediaStorage::DISK)->put($path, fopen($file->getRealPath(), 'r'), [
            'ContentType' => $contentType,
        ]);
    }

    private function temporaryUrl(?string $stored): ?string
    {
        return MediaStorage::temporaryUrl($stored);
    }

    private function deleteStoredObject(?string $storedPath): void
    {
        $path = MediaStorage::key($storedPath);

        if ($path === null || ! Storage::disk(MediaStorage::DISK)->exists($path)) {
            return;
        }

        try {
            if (Storage::disk(MediaStorage::DISK)->delete($path) === false) {
                Log::warning('Failed to delete stored object', [
                    'disk' => MediaStorage::DISK,
                    'path' => $path,
                ]);
            }
        } catch (Throwable $exception) {
            Log::warning('Failed to delete stored object', [
                'disk' => MediaStorage::DISK,
                'path' => $path,
                'exception' => $exception->getMessage(),
            ]);
        }
    }

    private function blankToNull(mixed $value): ?string
    {
        if (! is_string($value)) {
            return null;
        }

        $trimmed = trim($value);

        return $trimmed === '' ? null : $trimmed;
    }

    private function nullableString(mixed $value): ?string
    {
        if (! is_string($value)) {
            return null;
        }

        $trimmed = trim($value);

        return $trimmed === '' ? null : $trimmed;
    }
}
