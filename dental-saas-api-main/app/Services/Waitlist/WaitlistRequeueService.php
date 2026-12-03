<?php

namespace App\Services\Waitlist;

use App\Enums\WaitlistStatus;
use App\Models\Appointment;
use App\Models\WaitlistEntry;

class WaitlistRequeueService
{
    /**
     * The appointment booked from the waitlist is going away (cancelled or
     * deleted): its entry goes back to waiting so the patient is not lost.
     * If the patient is already waiting through another entry, this one is
     * removed instead. Call inside the transaction that cancels or deletes.
     *
     * @return WaitlistEntry|null the entry when it is back to waiting
     */
    public function releaseAppointment(Appointment $appointment): ?WaitlistEntry
    {
        $entry = WaitlistEntry::query()
            ->where('appointment_id', $appointment->id)
            ->where('status', WaitlistStatus::BOOKED)
            ->lockForUpdate()
            ->first();

        if ($entry === null) {
            return null;
        }

        $alreadyWaiting = WaitlistEntry::query()
            ->where('patient_id', $entry->patient_id)
            ->where('status', WaitlistStatus::WAITING)
            ->exists();

        $entry->status = $alreadyWaiting ? WaitlistStatus::REMOVED : WaitlistStatus::WAITING;
        $entry->appointment_id = null;
        $entry->save();

        return $alreadyWaiting ? null : $entry;
    }
}
