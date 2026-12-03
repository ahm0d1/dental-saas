<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Concerns\HasUuids;
use Illuminate\Database\Eloquent\Model;

class WhatsappPlatformSetting extends Model
{
    use HasUuids;

    protected $fillable = [
        'enabled',
        'confirmation_enabled',
        'reminder_enabled',
        'confirmation_template',
        'reminder_template',
    ];

    protected function casts(): array
    {
        return [
            'enabled' => 'boolean',
            'confirmation_enabled' => 'boolean',
            'reminder_enabled' => 'boolean',
        ];
    }
}
