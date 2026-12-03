<?php

namespace App\Services\Scheduling;

use App\Enums\AppointmentStatus;
use App\Exceptions\DailyLimitReached;
use App\Models\Appointment;
use App\Models\ClinicBookingSetting;
use App\Models\Patient;
use App\Support\PersonName;
use Illuminate\Support\Carbon;
use Illuminate\Support\Collection;
use Illuminate\Support\Facades\DB;

/**
 * One online booking per phone on one clinic-local day.
 * Call lockPhoneDay before the doctor lock, then assertCapacity.
 */
class PhoneDayBookingLimit
{
    /**
     * @var list<AppointmentStatus>
     */
    public const COUNTED = [
        AppointmentStatus::PENDING_CONFIRMATION,
        AppointmentStatus::SCHEDULED,
        AppointmentStatus::CHECKED_IN,
        AppointmentStatus::IN_PROGRESS,
        AppointmentStatus::COMPLETED,
    ];

    public function lockPhoneDay(string $tenantId, string $e164, Carbon $startUtc): void
    {
        if (DB::transactionLevel() < 1) {
            throw new \RuntimeException('The phone-day lock must run inside a database transaction.');
        }

        DB::select('select pg_advisory_xact_lock(hashtext(?::text))', [
            $tenantId.':'.$e164.':'.$this->localDate($startUtc),
        ]);
    }

    public function assertCapacity(
        string $tenantId,
        string $e164,
        string $name,
        Carbon $startUtc,
        ?string $ignoreAppointmentId = null,
        ?string $ip = null,
    ): void {
        $rows = $this->matching($e164, $startUtc, $ignoreAppointmentId);
        $needle = PersonName::normalize($name);
        $samePerson = $needle !== '' && $rows->contains(function (Appointment $row) use ($needle): bool {
            if (PersonName::normalize((string) $row->submitted_name) === $needle) {
                return true;
            }

            $patient = $row->patient;

            return $patient !== null
                && ! $patient->is_portal_placeholder
                && PersonName::normalize((string) $patient->full_name) === $needle;
        });

        if ($samePerson || $rows->isNotEmpty()) {
            $this->deny($tenantId, $e164, $ip);
        }
    }

    public function requestsOnDay(Appointment $appointment): int
    {
        $e164 = $appointment->submitted_phone_e164;
        if (! is_string($e164) || $e164 === '') {
            return 0;
        }

        return $this->matching($e164, $appointment->scheduled_at, null)->count();
    }

    /**
     * @return list<string>
     */
    public function patientTimes(string $patientId, string $localDate, ?string $exceptId = null): array
    {
        [$start, $end] = $this->boundsForDate($localDate);

        return Appointment::query()
            ->where('patient_id', $patientId)
            ->where('scheduled_at', '>=', $start)
            ->where('scheduled_at', '<', $end)
            ->whereIn('status', self::COUNTED)
            ->when($exceptId, fn ($query) => $query->whereKeyNot($exceptId))
            ->orderBy('scheduled_at')
            ->get()
            ->map(fn (Appointment $row): string => $row->scheduled_at->timezone($this->zone())->format('H:i'))
            ->all();
    }

    /**
     * @return Collection<int, Appointment>
     */
    private function matching(string $e164, Carbon $startUtc, ?string $ignoreAppointmentId): Collection
    {
        [$start, $end] = $this->bounds($startUtc);

        return Appointment::query()
            ->with(['patient' => fn ($query) => $query->withoutGlobalScope(Patient::PLACEHOLDER_SCOPE)])
            ->where('scheduled_at', '>=', $start)
            ->where('scheduled_at', '<', $end)
            ->whereIn('status', self::COUNTED)
            ->when($ignoreAppointmentId, fn ($query) => $query->whereKeyNot($ignoreAppointmentId))
            ->where(function ($query) use ($e164): void {
                $query->where('submitted_phone_e164', $e164)
                    ->orWhereHas('patient', function ($patient) use ($e164): void {
                        $patient->withoutGlobalScope(Patient::PLACEHOLDER_SCOPE)
                            ->where('is_portal_placeholder', false)
                            ->where('phone_e164', $e164);
                    });
            })
            ->get();
    }

    /**
     * @return array{0: Carbon, 1: Carbon}
     */
    private function bounds(Carbon $startUtc): array
    {
        $day = $startUtc->copy()->timezone($this->zone())->startOfDay();

        return [$day->copy()->utc(), $day->copy()->addDay()->utc()];
    }

    /**
     * @return array{0: Carbon, 1: Carbon}
     */
    private function boundsForDate(string $localDate): array
    {
        $day = Carbon::parse($localDate, $this->zone())->startOfDay();

        return [$day->copy()->utc(), $day->copy()->addDay()->utc()];
    }

    private function localDate(Carbon $startUtc): string
    {
        return $startUtc->copy()->timezone($this->zone())->toDateString();
    }

    private function zone(): string
    {
        $timezone = (string) $this->setting()->timezone;

        return $timezone !== '' ? $timezone : (string) config('clinic.timezone', 'Africa/Cairo');
    }

    private function setting(): ClinicBookingSetting
    {
        return ClinicBookingSetting::query()->first()
            ?? new ClinicBookingSetting(ClinicBookingSetting::defaults());
    }

    private function deny(string $tenantId, string $e164, ?string $ip): void
    {
        throw new DailyLimitReached($tenantId, $e164, $ip);
    }
}
