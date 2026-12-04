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

    /**
     * requestsOnDay for a whole list in one query (the booking requests page).
     *
     * @param  iterable<Appointment>  $appointments
     * @return array<string, int> appointment id => requests from that phone on its day
     */
    public function requestsOnDayFor(iterable $appointments): array
    {
        $zone = $this->zone();
        $counts = [];
        $days = [];
        $from = null;
        $to = null;

        foreach ($appointments as $appointment) {
            $e164 = $appointment->submitted_phone_e164;
            $counts[$appointment->id] = 0;
            if (! is_string($e164) || $e164 === '') {
                continue;
            }

            $day = $appointment->scheduled_at->copy()->timezone($zone)->startOfDay();
            $start = $day->copy()->utc();
            $end = $day->copy()->addDay()->utc();
            $days[$appointment->id] = [$e164, $start, $end];
            $from = $from === null || $start->lt($from) ? $start : $from;
            $to = $to === null || $end->gt($to) ? $end : $to;
        }

        if ($days === []) {
            return $counts;
        }

        $phones = array_values(array_unique(array_column($days, 0)));
        $rows = Appointment::query()
            ->with(['patient' => fn ($query) => $query->withoutGlobalScope(Patient::PLACEHOLDER_SCOPE)])
            ->where('scheduled_at', '>=', $from)
            ->where('scheduled_at', '<', $to)
            ->whereIn('status', self::COUNTED)
            ->where(function ($query) use ($phones): void {
                $query->whereIn('submitted_phone_e164', $phones)
                    ->orWhereHas('patient', function ($patient) use ($phones): void {
                        $patient->withoutGlobalScope(Patient::PLACEHOLDER_SCOPE)
                            ->where('is_portal_placeholder', false)
                            ->whereIn('phone_e164', $phones);
                    });
            })
            ->get();

        // Same rule as matching(): the submitted phone, or a real patient's phone, on that day.
        foreach ($days as $id => [$e164, $start, $end]) {
            $counts[$id] = $rows->filter(function (Appointment $row) use ($e164, $start, $end): bool {
                if ($row->scheduled_at->lt($start) || $row->scheduled_at->gte($end)) {
                    return false;
                }

                $patient = $row->patient;

                return $row->submitted_phone_e164 === $e164
                    || ($patient !== null && ! $patient->is_portal_placeholder && $patient->phone_e164 === $e164);
            })->count();
        }

        return $counts;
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
