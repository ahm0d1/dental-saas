<?php

namespace App\Models;

use App\Models\Concerns\BelongsToTenant;
use Illuminate\Database\Eloquent\Concerns\HasUuids;
use Illuminate\Database\Eloquent\Model;

class ClinicBookingSetting extends Model
{
    use BelongsToTenant, HasUuids;

    protected $fillable = [
        'slug',
        'online_booking_enabled',
        'whatsapp_enabled',
        'public_name',
        'contact_phone',
        'timezone',
        'min_notice_minutes',
        'max_horizon_days',
        'pending_expiry_working_minutes',
        'reschedule_hold_working_minutes',
        'temp_hold_minutes',
        'self_cancel_cutoff_hours',
        'max_active_upcoming_per_phone',
        'max_pending_per_phone',
        'max_bookings_per_phone_per_day',
        'online_slot_minutes',
        'allow_reschedule_any_doctor',
    ];

    protected function casts(): array
    {
        return [
            'online_booking_enabled' => 'boolean',
            'whatsapp_enabled' => 'boolean',
            'allow_reschedule_any_doctor' => 'boolean',
            'min_notice_minutes' => 'integer',
            'max_horizon_days' => 'integer',
            'pending_expiry_working_minutes' => 'integer',
            'reschedule_hold_working_minutes' => 'integer',
            'temp_hold_minutes' => 'integer',
            'self_cancel_cutoff_hours' => 'integer',
            'max_active_upcoming_per_phone' => 'integer',
            'max_pending_per_phone' => 'integer',
            'max_bookings_per_phone_per_day' => 'integer',
            'online_slot_minutes' => 'integer',
        ];
    }

    /**
     * @return array<string, mixed>
     */
    public static function defaults(): array
    {
        return [
            'slug' => null,
            'online_booking_enabled' => false,
            'whatsapp_enabled' => false,
            'public_name' => null,
            'contact_phone' => null,
            'timezone' => 'Africa/Cairo',
            'min_notice_minutes' => 60,
            'max_horizon_days' => 60,
            'pending_expiry_working_minutes' => 30,
            'reschedule_hold_working_minutes' => 30,
            'temp_hold_minutes' => 5,
            'self_cancel_cutoff_hours' => 12,
            'max_active_upcoming_per_phone' => 3,
            'max_pending_per_phone' => 2,
            'max_bookings_per_phone_per_day' => 1,
            'online_slot_minutes' => 30,
            'allow_reschedule_any_doctor' => false,
        ];
    }
}
