<?php

namespace App\Services;

use App\Enums\UserRole;
use App\Models\ClinicBookingSetting;
use App\Models\ClinicBookingSlug;
use App\Models\ClinicVisitType;
use App\Models\User;
use Illuminate\Support\Facades\DB;

class ClinicBookingSettingsService
{
    /**
     * @return array<string, mixed>
     */
    public function present(string $tenantId): array
    {
        $stored = ClinicBookingSetting::query()->first();
        $values = $stored === null
            ? ClinicBookingSetting::defaults()
            : array_merge(ClinicBookingSetting::defaults(), $stored->only(array_keys(ClinicBookingSetting::defaults())));

        $savedTypes = ClinicVisitType::query()->get()->keyBy('key');
        $visitTypes = [];
        foreach (ClinicVisitType::defaultDurations() as $key => $duration) {
            $row = $savedTypes->get($key);
            $visitTypes[] = [
                'key' => $key,
                'duration_minutes' => $row->duration_minutes ?? $duration,
                'enabled_online' => (bool) ($row->enabled_online ?? false),
            ];
        }

        $doctors = User::query()
            ->where('is_active', true)
            ->where(function ($query) use ($tenantId) {
                User::constrainUsersWithClinicRole($query, $tenantId, UserRole::DOCTOR->value);
            })
            ->orderBy('name')
            ->get(['id', 'name', 'accepts_online_booking'])
            ->map(fn (User $doctor) => [
                'id' => $doctor->id,
                'name' => $doctor->name,
                'accepts_online_booking' => (bool) $doctor->accepts_online_booking,
            ])
            ->values()
            ->all();

        return [
            ...$values,
            'visit_types' => $visitTypes,
            'doctors' => $doctors,
        ];
    }

    /**
     * @param  array<string, mixed>  $data
     * @return array<string, mixed>
     */
    public function update(string $tenantId, array $data): array
    {
        DB::transaction(function () use ($data): void {
            $setting = ClinicBookingSetting::query()->first() ?? new ClinicBookingSetting(ClinicBookingSetting::defaults());
            $previousSlug = $setting->exists ? $setting->slug : null;

            $setting->fill(array_intersect_key($data, ClinicBookingSetting::defaults()));
            $setting->save();

            if (is_string($previousSlug) && $previousSlug !== '' && $previousSlug !== $setting->slug) {
                ClinicBookingSlug::query()->create([
                    'slug' => $previousSlug,
                    'retired_at' => now(),
                ]);
            }

            foreach ($data['visit_types'] ?? [] as $type) {
                ClinicVisitType::query()->updateOrCreate(
                    ['key' => $type['key']],
                    [
                        'duration_minutes' => $type['duration_minutes'],
                        'enabled_online' => $type['enabled_online'],
                    ],
                );
            }

            foreach ($data['doctors'] ?? [] as $doctor) {
                $user = User::query()->find($doctor['id']);
                if ($user === null) {
                    continue;
                }

                $user->accepts_online_booking = (bool) $doctor['accepts_online_booking'];
                $user->save();
            }
        });

        return $this->present($tenantId);
    }
}
