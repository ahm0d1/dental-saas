<?php

namespace App\Services;

use App\Models\Medicine;
use Illuminate\Contracts\Pagination\LengthAwarePaginator;
use Illuminate\Database\UniqueConstraintViolationException;
use Illuminate\Validation\ValidationException;

class MedicineService
{
    public function list(?string $search, bool $isActive, int $perPage): LengthAwarePaginator
    {
        $query = Medicine::query()
            ->where('is_active', $isActive)
            ->orderBy('name')
            ->orderBy('id');

        $search = is_string($search) ? trim($search) : null;

        if ($search !== null && $search !== '') {
            $pattern = '%'.addcslashes($search, '%_\\').'%';
            $query->where('name', 'ilike', $pattern);
        }

        return $query->paginate($perPage);
    }

    /**
     * Create a medicine. A deactivated row with the same name is reactivated
     * and its defaults are replaced by this payload.
     *
     * @param  array<string, mixed>  $data
     */
    public function create(array $data): Medicine
    {
        $attributes = $this->attributes($data);

        $existing = Medicine::query()
            ->where('name', $attributes['name'])
            ->where('is_active', false)
            ->first();

        if ($existing) {
            $existing->update($attributes);

            return $existing->refresh();
        }

        try {
            return Medicine::query()->create($attributes);
        } catch (UniqueConstraintViolationException) {
            throw ValidationException::withMessages([
                'name' => __('validation.unique', ['attribute' => 'name']),
            ]);
        }
    }

    /**
     * @param  array<string, mixed>  $data
     */
    public function update(Medicine $medicine, array $data): Medicine
    {
        $medicine->update($this->changes($data));

        return $medicine->refresh();
    }

    public function deactivate(Medicine $medicine): Medicine
    {
        $medicine->update(['is_active' => false]);

        return $medicine->refresh();
    }

    public function restore(Medicine $medicine): Medicine
    {
        $medicine->update(['is_active' => true]);

        return $medicine->refresh();
    }

    /**
     * @param  array<string, mixed>  $data
     * @return array<string, mixed>
     */
    private function attributes(array $data): array
    {
        return [
            'name' => $data['name'],
            'default_dose' => $this->blankToNull($data['default_dose'] ?? null),
            'default_frequency' => $this->blankToNull($data['default_frequency'] ?? null),
            'default_duration' => $this->blankToNull($data['default_duration'] ?? null),
            'default_instructions' => $this->blankToNull($data['default_instructions'] ?? null),
            'is_active' => true,
        ];
    }

    /**
     * @param  array<string, mixed>  $data
     * @return array<string, mixed>
     */
    private function changes(array $data): array
    {
        $changes = [];

        if (array_key_exists('name', $data)) {
            $changes['name'] = $data['name'];
        }

        foreach (['default_dose', 'default_frequency', 'default_duration', 'default_instructions'] as $field) {
            if (array_key_exists($field, $data)) {
                $changes[$field] = $this->blankToNull($data[$field]);
            }
        }

        return $changes;
    }

    private function blankToNull(mixed $value): ?string
    {
        if (! is_string($value)) {
            return null;
        }

        $trimmed = trim($value);

        return $trimmed === '' ? null : $trimmed;
    }
}
