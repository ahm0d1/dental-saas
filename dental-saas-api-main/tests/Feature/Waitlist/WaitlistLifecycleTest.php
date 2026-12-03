<?php

namespace Tests\Feature\Waitlist;

use App\Enums\UserRole;
use App\Enums\WaitlistStatus;
use App\Models\Appointment;
use App\Models\AuditLog;
use App\Models\Patient;
use App\Models\User;
use App\Models\WaitlistEntry;
use Tests\TestCase;

class WaitlistLifecycleTest extends TestCase
{
    public function test_cancelling_an_appointment_booked_from_the_waitlist_puts_the_entry_back_to_waiting(): void
    {
        $this->actingAsTenantUser(role: UserRole::OWNER);
        [$entry, $appointmentId] = $this->bookedEntry();

        $this->patchJson("/api/v1/appointments/{$appointmentId}/status", ['status' => 'cancelled'])
            ->assertOk()
            ->assertJsonPath('data.status', 'cancelled')
            ->assertJsonPath('data.requeued_waitlist_entry.id', $entry->id)
            ->assertJsonPath('data.requeued_waitlist_entry.status', 'waiting')
            ->assertJsonPath('data.requeued_waitlist_entry.appointment_id', null);

        $this->assertDatabaseHas('waitlist_entries', [
            'id' => $entry->id,
            'status' => WaitlistStatus::WAITING->value,
            'appointment_id' => null,
        ]);

        $log = AuditLog::query()
            ->where('auditable_id', $entry->id)
            ->where('action', 'updated')
            ->latest('id')
            ->first();
        $this->assertNotNull($log);
        $this->assertSame('booked', $log->old_values['status']);
        $this->assertSame($appointmentId, $log->old_values['appointment_id']);
        $this->assertSame('waiting', $log->new_values['status']);
    }

    public function test_deleting_an_appointment_booked_from_the_waitlist_puts_the_entry_back_to_waiting(): void
    {
        $this->actingAsTenantUser(role: UserRole::OWNER);
        [$entry, $appointmentId] = $this->bookedEntry();

        $this->deleteJson("/api/v1/appointments/{$appointmentId}")
            ->assertOk()
            ->assertJsonPath('data.requeued_waitlist_entry.id', $entry->id)
            ->assertJsonPath('data.requeued_waitlist_entry.status', 'waiting');

        $this->assertDatabaseMissing('appointments', ['id' => $appointmentId]);
        $this->assertDatabaseHas('waitlist_entries', [
            'id' => $entry->id,
            'status' => WaitlistStatus::WAITING->value,
            'appointment_id' => null,
        ]);
        $this->assertTrue(
            AuditLog::query()->where('auditable_id', $entry->id)->where('action', 'updated')->exists(),
        );
    }

    public function test_a_no_show_keeps_the_entry_booked(): void
    {
        $this->actingAsTenantUser(role: UserRole::OWNER);
        [$entry, $appointmentId] = $this->bookedEntry();

        $this->patchJson("/api/v1/appointments/{$appointmentId}/status", ['status' => 'no_show'])
            ->assertOk()
            ->assertJsonMissingPath('data.requeued_waitlist_entry');

        $this->assertDatabaseHas('waitlist_entries', [
            'id' => $entry->id,
            'status' => WaitlistStatus::BOOKED->value,
            'appointment_id' => $appointmentId,
        ]);
    }

    public function test_cancelling_or_deleting_an_ordinary_appointment_requeues_nothing(): void
    {
        $this->actingAsTenantUser(role: UserRole::OWNER);
        $cancelled = Appointment::factory()->create();
        $deleted = Appointment::factory()->create();

        $this->patchJson("/api/v1/appointments/{$cancelled->id}/status", ['status' => 'cancelled'])
            ->assertOk()
            ->assertJsonPath('data.requeued_waitlist_entry', null);

        $this->deleteJson("/api/v1/appointments/{$deleted->id}")
            ->assertOk()
            ->assertJsonPath('data.requeued_waitlist_entry', null);
    }

    public function test_the_entry_is_removed_instead_when_the_patient_is_already_waiting_again(): void
    {
        $this->actingAsTenantUser(role: UserRole::OWNER);
        [$entry, $appointmentId] = $this->bookedEntry();
        $newer = WaitlistEntry::factory()->create(['patient_id' => $entry->patient_id]);

        $this->patchJson("/api/v1/appointments/{$appointmentId}/status", ['status' => 'cancelled'])
            ->assertOk()
            ->assertJsonPath('data.requeued_waitlist_entry', null);

        $this->assertSame(WaitlistStatus::REMOVED, $entry->fresh()->status);
        $this->assertNull($entry->fresh()->appointment_id);
        $this->assertSame(WaitlistStatus::WAITING, $newer->fresh()->status);
    }

    public function test_a_patient_can_have_only_one_waiting_entry(): void
    {
        $this->actingAsTenantUser(role: UserRole::OWNER);
        $patient = Patient::factory()->create();
        $payload = ['patient_id' => $patient->id, 'duration_minutes' => 30, 'date_from' => $this->clinicDate(1)];

        $first = $this->postJson('/api/v1/waitlist', $payload)->assertCreated()->json('data.id');

        $this->postJson('/api/v1/waitlist', $payload)
            ->assertUnprocessable()
            ->assertJsonValidationErrors(['patient_id']);

        $this->deleteJson("/api/v1/waitlist/{$first}")->assertOk();

        $this->postJson('/api/v1/waitlist', $payload)->assertCreated();
        $this->assertSame(1, WaitlistEntry::query()->where('status', WaitlistStatus::WAITING)->count());
    }

    public function test_a_patient_with_a_booked_entry_can_join_the_waitlist_again(): void
    {
        $this->actingAsTenantUser(role: UserRole::OWNER);
        [$entry] = $this->bookedEntry();

        $this->postJson('/api/v1/waitlist', [
            'patient_id' => $entry->patient_id,
            'duration_minutes' => 30,
            'date_from' => $this->clinicDate(1),
        ])->assertCreated();
    }

    public function test_expired_entries_are_listed_apart_and_flagged(): void
    {
        $this->actingAsTenantUser(role: UserRole::OWNER);
        $active = WaitlistEntry::factory()->create(['date_from' => $this->clinicDate(-3), 'date_to' => $this->clinicDate(0)]);
        $openEnded = WaitlistEntry::factory()->create(['date_from' => $this->clinicDate(-3), 'date_to' => null]);
        $expired = WaitlistEntry::factory()->create(['date_from' => $this->clinicDate(-3), 'date_to' => $this->clinicDate(-1)]);

        $waitingIds = collect($this->getJson('/api/v1/waitlist')->assertOk()->json('data.items'))->pluck('id');
        $this->assertTrue($waitingIds->contains($active->id));
        $this->assertTrue($waitingIds->contains($openEnded->id));
        $this->assertFalse($waitingIds->contains($expired->id));

        $this->getJson('/api/v1/waitlist?status=expired')
            ->assertOk()
            ->assertJsonCount(1, 'data.items')
            ->assertJsonPath('data.items.0.id', $expired->id)
            ->assertJsonPath('data.items.0.is_expired', true);

        $this->getJson('/api/v1/waitlist?status=nonsense')
            ->assertUnprocessable()
            ->assertJsonValidationErrors(['status']);
    }

    public function test_an_expired_entry_cannot_be_booked_until_its_dates_are_moved(): void
    {
        $this->actingAsTenantUser(role: UserRole::OWNER);
        $doctor = User::factory()->doctor()->create();
        $entry = WaitlistEntry::factory()->create([
            'date_from' => $this->clinicDate(-5),
            'date_to' => $this->clinicDate(-1),
            'duration_minutes' => 30,
        ]);
        $booking = [
            'doctor_id' => $doctor->id,
            'scheduled_at' => $this->scheduledAtWithinClinicHours(),
            'duration_minutes' => 30,
        ];

        $this->postJson("/api/v1/waitlist/{$entry->id}/book", $booking)->assertUnprocessable();
        $this->assertSame(WaitlistStatus::WAITING, $entry->fresh()->status);
        $this->assertSame(0, Appointment::query()->count());

        $this->patchJson("/api/v1/waitlist/{$entry->id}", [
            'date_from' => $this->clinicDate(0),
            'date_to' => $this->clinicDate(7),
        ])->assertOk()->assertJsonPath('data.is_expired', false);

        $this->postJson("/api/v1/waitlist/{$entry->id}/book", $booking)
            ->assertCreated()
            ->assertJsonPath('data.entry.status', 'booked');
    }

    /**
     * @return array{0: WaitlistEntry, 1: string}
     */
    private function bookedEntry(): array
    {
        $doctor = User::factory()->doctor()->create();
        $entry = WaitlistEntry::factory()->create(['duration_minutes' => 30]);

        $appointmentId = $this->postJson("/api/v1/waitlist/{$entry->id}/book", [
            'doctor_id' => $doctor->id,
            'scheduled_at' => $this->scheduledAtWithinClinicHours(),
            'duration_minutes' => 30,
        ])->assertCreated()->json('data.appointment.id');

        return [$entry->fresh(), $appointmentId];
    }

    private function clinicDate(int $days): string
    {
        return now()->timezone((string) config('clinic.timezone'))->addDays($days)->toDateString();
    }
}
