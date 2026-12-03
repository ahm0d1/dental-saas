<?php

namespace App\Enums;

/**
 * Languages the app supports, for saved user settings and the Accept-Language header.
 */
enum AppLocale: string
{
    case EN = 'en';
    case AR = 'ar';
}
