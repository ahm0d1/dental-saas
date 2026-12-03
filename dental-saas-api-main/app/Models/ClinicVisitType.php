<?php

namespace App\Models;

use App\Models\Concerns\BelongsToTenant;
use Illuminate\Database\Eloquent\Concerns\HasUuids;
use Illuminate\Database\Eloquent\Model;

class ClinicVisitType extends Model
{
    use BelongsToTenant, HasUuids;

    public const KEYS = ['consultation', 'follow_up'];

    protected $fillable = [
        'key',
        'duration_minutes',
        'enabled_online',
    ];

    protected function casts(): array
    {
        return [
            'duration_minutes' => 'integer',
            'enabled_online' => 'boolean',
        ];
    }

    /**
     * Examination is deferred to Phase 2 so the staff appointment type list stays unchanged.
     *
     * @return array<string, int>
     */
    public static function defaultDurations(): array
    {
        return [
            'consultation' => 30,
            'follow_up' => 15,
        ];
    }
}
