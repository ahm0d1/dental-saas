<?php

namespace App\Models;

use App\Models\Concerns\BelongsToTenant;
use Illuminate\Database\Eloquent\Concerns\HasUuids;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Support\Carbon;

/**
 * @property string $slug
 * @property Carbon $retired_at
 */
class ClinicBookingSlug extends Model
{
    use BelongsToTenant, HasUuids;

    protected $table = 'clinic_booking_slug_history';

    protected $fillable = [
        'slug',
        'retired_at',
    ];

    protected function casts(): array
    {
        return [
            'retired_at' => 'datetime',
        ];
    }
}
