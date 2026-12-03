<?php

namespace App\Services\Waitlist;

use App\Enums\WaitlistStatus;
use App\Models\WaitlistEntry;
use Illuminate\Database\Eloquent\Collection;

class WaitlistMatcher
{
    /**
     * Waiting entries that can take this freed slot, oldest first.
     *
     * An entry fits when the slot day is inside its date range, the doctor
     * is the preferred one (or none was preferred), and the overlap between
     * the slot and the entry's time window is long enough for its duration.
     * Times are clinic-local clock times. Tenant scope comes from BelongsToTenant.
     *
     * @return Collection<int, WaitlistEntry>
     */
    public function match(
        string $doctorId,
        string $date,
        string $startTime,
        int $durationMinutes,
        ?string $excludePatientId = null,
    ): Collection {
        $slotStart = $this->toMinutes($startTime);
        $slotEnd = $slotStart + $durationMinutes;

        return WaitlistEntry::query()
            ->with(['patient', 'preferredDoctor', 'treatmentTemplate'])
            ->where('status', WaitlistStatus::WAITING)
            ->where('date_from', '<=', $date)
            ->where(function ($query) use ($date) {
                $query->whereNull('date_to')
                    ->orWhere('date_to', '>=', $date);
            })
            ->where(function ($query) use ($doctorId) {
                $query->whereNull('preferred_doctor_id')
                    ->orWhere('preferred_doctor_id', $doctorId);
            })
            ->where('duration_minutes', '<=', $durationMinutes)
            ->when($excludePatientId !== null, fn ($query) => $query->where('patient_id', '!=', $excludePatientId))
            ->orderBy('created_at')
            ->orderBy('id')
            ->get()
            ->filter(fn (WaitlistEntry $entry): bool => $this->fitsWindow($entry, $slotStart, $slotEnd))
            ->values();
    }

    private function fitsWindow(WaitlistEntry $entry, int $slotStart, int $slotEnd): bool
    {
        $start = $entry->time_from === null ? $slotStart : max($slotStart, $this->toMinutes($entry->time_from));
        $end = $entry->time_to === null ? $slotEnd : min($slotEnd, $this->toMinutes($entry->time_to));

        return $end - $start >= $entry->duration_minutes;
    }

    private function toMinutes(string $clock): int
    {
        [$hours, $minutes] = array_map('intval', explode(':', substr($clock, 0, 5)));

        return $hours * 60 + $minutes;
    }
}
