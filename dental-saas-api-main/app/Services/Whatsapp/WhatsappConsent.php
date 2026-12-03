<?php

namespace App\Services\Whatsapp;

use App\Models\Appointment;
use App\Models\BookingConsent;

/**
 * The one consent rule for every WhatsApp message type (confirmation, reminder,
 * cancellation, rejection).
 *
 * - A known patient gets messages unless staff recorded that they asked to stop
 *   (patients.whatsapp_opt_in = false).
 * - A pending online booking has no patient yet, so it needs the consent ticked
 *   on the booking form.
 */
final class WhatsappConsent
{
    /**
     * @return string|null the skip reason, or null when the message may be sent
     */
    public static function blockReason(Appointment $appointment): ?string
    {
        $appointment->loadMissing('patient');
        if ($appointment->patient !== null) {
            return $appointment->patient->receivesWhatsapp() ? null : 'opted_out';
        }

        $formConsent = BookingConsent::query()
            ->withoutGlobalScope('tenant')
            ->where('appointment_id', $appointment->id)
            ->exists();

        return $formConsent ? null : 'no_opt_in';
    }
}
