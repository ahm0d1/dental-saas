<?php

namespace Tests\Feature\Waitlist;

use App\Enums\AppointmentStatus;
use App\Enums\UserRole;
use App\Enums\WaitlistStatus;
use App\Models\Appointment;
use App\Models\User;
use App\Models\WaitlistEntry;
use Tests\TestCase;

class WaitlistBookingTest extends TestCase
{
    public function test_booking_creates_the_appointment_and_marks_the_entry_booked(): void
    {
        $this->actingAsTenantUser(role: UserRole::OWNER);
        $doctor = User::factory()->doctor()->create();
        $entry = WaitlistEntry::factory()->create(['duration_minutes' => 30]);
        $when = $this->scheduledAtWithinClinicHours();

        $response = $this->postJson("/api/v1/waitlist/{$entry->id}/book", [
            'doctor_id' => $doctor->id,
            'scheduled_at' => $when,
            'duration_minutes' => 30,
        ]);

        $response->assertCreated()
            ->assertJsonPath('data.entry.status', 'booked')
            ->assertJsonPath('data.entry.appointment_id', $response->json('data.appointment.id'))
            ->assertJsonPath('data.appointment.patient_id', $entry->patient_id)
            ->assertJsonPath('data.appointment.doctor_id', $doctor->id);

        $this->assertDatabaseHas('waitlist_entries', [
            'id' => $entry->id,
            'status' => WaitlistStatus::BOOKED->value,
            'appointment_id' => $response->json('data.appointment.id'),
        ]);
    }

    public function test_null_service_without_duration_is_rejected(): void
    {
        $this->actingAsTenantUser(role: UserRole::OWNER);
        $doctor = User::factory()->doctor()->create();
        $entry = WaitlistEntry::factory()->create();

        $this->postJson("/api/v1/waitlist/{$entry->id}/book", [
            'doctor_id' => $doctor->id,
            'scheduled_at' => $this->scheduledAtWithinClinicHours(),
            'service_id' => null,
        ])->assertUnprocessable()->assertJsonValidationErrors(['duration_minutes']);

        $this->assertSame(WaitlistStatus::WAITING, $entry->fresh()->status);
    }

    public function test_booking_an_overlapping_slot_is_rejected(): void
    {
        $this->actingAsTenantUser(role: UserRole::OWNER);
        $doctor = User::factory()->doctor()->create();
        $entry = WaitlistEntry::factory()->create();
        $when = $this->scheduledAtWithinClinicHours();

        Appointment::factory()->create([
            'doctor_id' => $doctor->id,
            'scheduled_at' => $when,
            'duration_minutes' => 30,
            'status' => AppointmentStatus::SCHEDULED,
        ]);

        $this->postJson("/api/v1/waitlist/{$entry->id}/book", [
            'doctor_id' => $doctor->id,
            'scheduled_at' => $when,
            'duration_minutes' => 30,
        ])->assertUnprocessable()->assertJsonValidationErrors(['doctor_id']);

        $this->assertSame(WaitlistStatus::WAITING, $entry->fresh()->status);
    }

    public function test_booking_outside_clinic_hours_is_rejected(): void
    {
        $this->actingAsTenantUser(role: UserRole::OWNER);
        $doctor = User::factory()->doctor()->create();
        $entry = WaitlistEntry::factory()->create();

        $this->postJson("/api/v1/waitlist/{$entry->id}/book", [
            'doctor_id' => $doctor->id,
            'scheduled_at' => $this->scheduledAtWithinClinicHours(1, '23:30'),
            'duration_minutes' => 30,
        ])->assertUnprocessable()->assertJsonValidationErrors(['scheduled_at']);

        $this->assertSame(WaitlistStatus::WAITING, $entry->fresh()->status);
    }

    public function test_booking_a_non_waiting_entry_is_rejected(): void
    {
        $this->actingAsTenantUser(role: UserRole::OWNER);
        $doctor = User::factory()->doctor()->create();
        $entry = WaitlistEntry::factory()->create(['status' => WaitlistStatus::REMOVED]);

        $this->postJson("/api/v1/waitlist/{$entry->id}/book", [
            'doctor_id' => $doctor->id,
            'scheduled_at' => $this->scheduledAtWithinClinicHours(),
            'duration_minutes' => 30,
        ])->assertUnprocessable()
            ->assertJsonPath('message', 'Only a waiting entry can be booked.');
    }

    public function test_a_no_show_slot_can_be_booked_from_the_waitlist(): void
    {
        $this->actingAsTenantUser(role: UserRole::OWNER);
        $doctor = User::factory()->doctor()->create();
        $entry = WaitlistEntry::factory()->create(['duration_minutes' => 30]);
        $when = $this->scheduledAtWithinClinicHours();

        Appointment::factory()->create([
            'patient_id' => $entry->patient_id,
            'doctor_id' => $doctor->id,
            'scheduled_at' => $when,
            'duration_minutes' => 30,
            'status' => AppointmentStatus::NO_SHOW,
        ]);

        $this->postJson("/api/v1/waitlist/{$entry->id}/book", [
            'doctor_id' => $doctor->id,
            'scheduled_at' => $when,
            'duration_minutes' => 30,
        ])->assertCreated()
            ->assertJsonPath('data.entry.status', 'booked');
    }
}
