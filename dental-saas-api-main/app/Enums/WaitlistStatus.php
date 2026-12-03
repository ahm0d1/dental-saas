<?php

namespace App\Enums;

enum WaitlistStatus: string
{
    case WAITING = 'waiting';
    case BOOKED = 'booked';
    case REMOVED = 'removed';
}
