<?php

namespace App\Services\Waitlist;

use App\Actions\Appointments\BookAppointmentAction;
use App\Enums\WaitlistStatus;
use App\Exceptions\WaitlistEntryNotWaitingException;
use App\Models\Appointment;
use App\Models\User;
use App\Models\WaitlistEntry;
use Illuminate\Support\Facades\DB;

class WaitlistBookingService
{
    public function __construct(
        private readonly BookAppointmentAction $bookAppointment,
    ) {}

    /**
     * @param  array<string, mixed>  $appointmentData
     * @return array{appointment: Appointment, entry: WaitlistEntry}
     */
    public function book(WaitlistEntry $entry, array $appointmentData, User $actor): array
    {
        return DB::transaction(function () use ($entry, $appointmentData, $actor): array {
            $locked = WaitlistEntry::query()->whereKey($entry->id)->lockForUpdate()->firstOrFail();

            if ($locked->status !== WaitlistStatus::WAITING) {
                throw new WaitlistEntryNotWaitingException('Only a waiting entry can be booked.');
            }

            if ($locked->isExpired()) {
                throw new WaitlistEntryNotWaitingException(__('waitlist.entry_expired'));
            }

            $appointmentData['patient_id'] = $locked->patient_id;

            $appointment = $this->bookAppointment->execute($appointmentData, $actor);

            $locked->status = WaitlistStatus::BOOKED;
            $locked->appointment_id = $appointment->id;
            $locked->save();
            $locked->load(['patient', 'preferredDoctor', 'treatmentTemplate']);

            return [
                'appointment' => $appointment,
                'entry' => $locked,
            ];
        });
    }
}
