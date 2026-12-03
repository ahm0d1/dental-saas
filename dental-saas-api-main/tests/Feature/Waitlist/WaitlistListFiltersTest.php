<?php

namespace Tests\Feature\Waitlist;

use App\Enums\UserRole;
use App\Enums\WaitlistStatus;
use App\Models\Patient;
use App\Models\User;
use App\Models\WaitlistEntry;
use Illuminate\Support\Facades\DB;
use Tests\TestCase;

class WaitlistListFiltersTest extends TestCase
{
    protected function setUp(): void
    {
        parent::setUp();

        $this->actingAsTenantUser(role: UserRole::OWNER);
    }

    public function test_status_all_lists_every_entry(): void
    {
        $waiting = WaitlistEntry::factory()->create();
        $booked = WaitlistEntry::factory()->create(['status' => WaitlistStatus::BOOKED]);
        $removed = WaitlistEntry::factory()->create(['status' => WaitlistStatus::REMOVED]);
        $expired = WaitlistEntry::factory()->create(['date_from' => $this->clinicDate(-5), 'date_to' => $this->clinicDate(-1)]);

        $ids = $this->ids('/api/v1/waitlist?status=all');

        $this->assertEqualsCanonicalizing([$waiting->id, $booked->id, $removed->id, $expired->id], $ids);
    }

    public function test_date_filter_keeps_entries_whose_range_covers_the_day(): void
    {
        $covers = WaitlistEntry::factory()->create(['date_from' => $this->clinicDate(1), 'date_to' => $this->clinicDate(5)]);
        $openEnded = WaitlistEntry::factory()->create(['date_from' => $this->clinicDate(2), 'date_to' => null]);
        $later = WaitlistEntry::factory()->create(['date_from' => $this->clinicDate(4), 'date_to' => null]);
        $ended = WaitlistEntry::factory()->create(['date_from' => $this->clinicDate(0), 'date_to' => $this->clinicDate(2)]);

        $ids = $this->ids('/api/v1/waitlist?date='.$this->clinicDate(3));

        $this->assertEqualsCanonicalizing([$covers->id, $openEnded->id], $ids);
        $this->assertNotContains($later->id, $ids);
        $this->assertNotContains($ended->id, $ids);

        $this->getJson('/api/v1/waitlist?date=13-11-2026')
            ->assertUnprocessable()
            ->assertJsonValidationErrors(['date']);
    }

    public function test_default_order_is_first_come_and_date_from_sort_puts_soonest_first(): void
    {
        $first = WaitlistEntry::factory()->create(['date_from' => $this->clinicDate(5)]);
        $second = WaitlistEntry::factory()->create(['date_from' => $this->clinicDate(1)]);
        DB::table('waitlist_entries')->where('id', $first->id)->update(['created_at' => now()->subHour()]);
        DB::table('waitlist_entries')->where('id', $second->id)->update(['created_at' => now()]);

        $this->assertSame([$first->id, $second->id], $this->ids('/api/v1/waitlist'));
        $this->assertSame([$second->id, $first->id], $this->ids('/api/v1/waitlist?sort=date_from'));

        $this->getJson('/api/v1/waitlist?sort=random')
            ->assertUnprocessable()
            ->assertJsonValidationErrors(['sort']);
    }

    public function test_search_matches_the_patient_name_or_phone(): void
    {
        $byName = WaitlistEntry::factory()->create([
            'patient_id' => Patient::factory()->create(['full_name' => 'Mona Adel', 'phone' => '01000000001'])->id,
        ]);
        $byPhone = WaitlistEntry::factory()->create([
            'patient_id' => Patient::factory()->create(['full_name' => 'Karim Samy', 'phone' => '01299998888'])->id,
        ]);

        $this->assertSame([$byName->id], $this->ids('/api/v1/waitlist?search=mona'));
        $this->assertSame([$byPhone->id], $this->ids('/api/v1/waitlist?search=9999'));
    }

    public function test_matches_can_leave_out_the_patient_who_gave_up_the_slot(): void
    {
        $doctor = User::factory()->doctor()->create();
        $leaving = WaitlistEntry::factory()->create();
        $other = WaitlistEntry::factory()->create();
        $query = [
            'doctor_id' => $doctor->id,
            'date' => '2026-11-02',
            'time' => '10:00',
            'duration_minutes' => 30,
        ];

        $all = collect($this->getJson('/api/v1/waitlist/matches?'.http_build_query($query))->assertOk()->json('data'))->pluck('id');
        $this->assertEqualsCanonicalizing([$leaving->id, $other->id], $all->all());

        $filtered = collect($this->getJson('/api/v1/waitlist/matches?'.http_build_query([
            ...$query,
            'exclude_patient_id' => $leaving->patient_id,
        ]))->assertOk()->json('data'))->pluck('id');
        $this->assertSame([$other->id], $filtered->all());
    }

    /**
     * @return array<int, string>
     */
    private function ids(string $url): array
    {
        return collect($this->getJson($url)->assertOk()->json('data.items'))->pluck('id')->all();
    }

    private function clinicDate(int $days): string
    {
        return now()->timezone((string) config('clinic.timezone'))->addDays($days)->toDateString();
    }
}
