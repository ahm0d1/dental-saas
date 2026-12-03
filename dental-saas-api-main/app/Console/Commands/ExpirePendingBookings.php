<?php

namespace App\Console\Commands;

use App\Services\Scheduling\BookingLifecycleService;
use Illuminate\Console\Command;

class ExpirePendingBookings extends Command
{
    protected $signature = 'bookings:expire-pending';

    protected $description = 'Expire pending portal bookings and reschedule holds whose deadline has passed.';

    public function handle(BookingLifecycleService $bookings): int
    {
        $count = $bookings->expireDue();
        $this->info("Expired {$count} pending bookings.");

        return self::SUCCESS;
    }
}
