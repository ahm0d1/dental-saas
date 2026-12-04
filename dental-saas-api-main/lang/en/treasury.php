<?php

return [
    'range_too_long' => 'The date range may not be longer than :days days.',
    'day_closed' => 'The treasury day :date is closed.',
    'already_closed' => 'This treasury day is already closed.',
    'future_date' => 'A day that has not started cannot be closed.',
    'count_required_to_close' => 'Count the cash to close the day.',
    'close_too_early' => 'The day can be closed from :time.',
    'day_not_closed' => 'Close the day before recording the cash count.',
    'already_counted' => 'The cash count of this day is already recorded.',
    'not_last_closed' => 'Only the last closed day can be reopened.',
    'reopened_day_open' => 'The day :date was reopened and is not closed yet. Close it before closing later days.',
    'notes_required_for_difference' => 'A note is required when the counted cash differs from the expected cash.',
    'handover_pending' => 'A hand-over is waiting to be received. The next person must receive it first.',
    'handover_received' => 'This hand-over was already received.',
    'handover_day_changed' => 'This hand-over belongs to a day that is already closed.',
    'handover_not_holder' => 'Only :name, who holds the drawer now, can hand it over.',
    'handover_same_user' => 'The person who handed the drawer over cannot receive it.',
    'nothing_to_review' => 'There is no difference to review.',
    'already_reviewed' => 'This difference was already reviewed.',
    'handover_not_final' => 'Review the hand-over after it is received or the day is closed.',
];
