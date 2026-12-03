<?php

namespace Tests\Feature\Waitlist;

use App\Enums\AppointmentStatus;
use App\Enums\UserRole;
use App\Enums\WaitlistStatus;
use App\Models\Appointment;
use App\Models\User;
use App\Models\WaitlistEntry;
use App\Services\Waitlist\WaitlistMatcher;
use Illuminate\Support\Carbon;
use Illuminate\Support\Facades\DB;
use Tests\TestCase;

class WaitlistMatcherTest extends TestCase
{
    private string $doctorId;

    protected function setUp(): void
    {
        parent::setUp();

        $this->actingAsTenantUser(role: UserRole::OWNER);
        $this->doctorId = User::factory()->doctor()->create()->id;
    }

    public function test_only_waiting_entries_match(): void
    {
        $waiting = $this->entry();
        $booked = $this->entry(['status' => WaitlistStatus::BOOKED]);

        $ids = $this->match()->pluck('id');

        $this->assertTrue($ids->contains($waiting->id));
        $this->assertFalse($ids->contains($booked->id));
    }

    public function test_preferred_doctor_must_be_empty_or_the_requested_doctor(): void
    {
        $otherDoctor = User::factory()->doctor()->create();
        $open = $this->entry();
        $mine = $this->entry(['preferred_doctor_id' => $this->doctorId]);
        $theirs = $this->entry(['preferred_doctor_id' => $otherDoctor->id]);

        $ids = $this->match()->pluck('id');

        $this->assertTrue($ids->contains($open->id));
        $this->assertTrue($ids->contains($mine->id));
        $this->assertFalse($ids->contains($theirs->id));
    }

    public function test_the_slot_day_must_be_inside_the_date_range(): void
    {
        $oneDay = $this->entry(['date_from' => '2026-11-02', 'date_to' => '2026-11-02']);
        $openEnded = $this->entry(['date_from' => '2026-11-01', 'date_to' => null]);
        $notYet = $this->entry(['date_from' => '2026-11-03', 'date_to' => null]);
        $ended = $this->entry(['date_from' => '2026-10-25', 'date_to' => '2026-11-01']);

        $ids = $this->match('2026-11-02')->pluck('id');

        $this->assertTrue($ids->contains($oneDay->id));
        $this->assertTrue($ids->contains($openEnded->id));
        $this->assertFalse($ids->contains($notYet->id));
        $this->assertFalse($ids->contains($ended->id));
    }

    public function test_the_overlap_with_the_time_window_must_fit_the_duration(): void
    {
        $entry = $this->entry([
            'time_from' => '09:00',
            'time_to' => '12:00',
            'duration_minutes' => 30,
        ]);

        $this->assertTrue($this->containsEntry($this->match('2026-11-02', '10:15', 60), $entry));
        $this->assertTrue($this->containsEntry($this->match('2026-11-02', '08:30', 60), $entry));
        $this->assertFalse($this->containsEntry($this->match('2026-11-02', '11:45', 30), $entry));
        $this->assertFalse($this->containsEntry($this->match('2026-11-02', '08:00', 30), $entry));
        $this->assertFalse($this->containsEntry($this->match('2026-11-02', '18:00', 60), $entry));
    }

    public function test_an_entry_without_a_time_window_fits_any_slot_long_enough(): void
    {
        $entry = $this->entry(['duration_minutes' => 30]);

        $this->assertTrue($this->containsEntry($this->match('2026-11-02', '18:00', 30), $entry));
        $this->assertTrue($this->containsEntry($this->match('2026-11-02', '09:00', 45), $entry));
        $this->assertFalse($this->containsEntry($this->match('2026-11-02', '10:00', 20), $entry));
    }

    public function test_a_cancelled_slot_and_a_no_show_slot_both_match(): void
    {
        foreach ([AppointmentStatus::CANCELLED, AppointmentStatus::NO_SHOW] as $index => $status) {
            $local = Carbon::now((string) config('clinic.timezone'))
                ->addDays(2 + $index)
                ->setTime(11, 0);

            $appointment = Appointment::factory()->create([
                'doctor_id' => $this->doctorId,
                'scheduled_at' => $local->copy()->utc(),
                'duration_minutes' => 30,
                'status' => $status,
            ]);

            $slot = $appointment->scheduled_at->copy()->timezone((string) config('clinic.timezone'));
            $entry = $this->entry([
                'date_from' => $slot->toDateString(),
                'date_to' => $slot->toDateString(),
                'time_from' => $slot->format('H:i'),
                'time_to' => $slot->copy()->addMinutes($appointment->duration_minutes)->format('H:i'),
                'duration_minutes' => $appointment->duration_minutes,
            ]);

            $this->assertTrue(
                $this->containsEntry($this->match($slot->toDateString(), $slot->format('H:i'), $appointment->duration_minutes), $entry),
                $status->value,
            );
        }
    }

    public function test_matches_are_ordered_by_created_at(): void
    {
        $newer = $this->entry();
        $older = $this->entry();
        DB::table('waitlist_entries')->where('id', $older->id)->update([
            'created_at' => now()->subHour(),
        ]);
        DB::table('waitlist_entries')->where('id', $newer->id)->update([
            'created_at' => now(),
        ]);

        $this->assertSame(
            [$older->id, $newer->id],
            $this->match()->pluck('id')->all(),
        );
    }

    private function entry(array $overrides = []): WaitlistEntry
    {
        return WaitlistEntry::factory()->create($overrides);
    }

    private function match(string $date = '2026-11-02', string $time = '10:00', int $duration = 30)
    {
        return app(WaitlistMatcher::class)->match($this->doctorId, $date, $time, $duration);
    }

    private function containsEntry($matches, WaitlistEntry $entry): bool
    {
        return $matches->contains(fn (WaitlistEntry $row): bool => $row->id === $entry->id);
    }
}
