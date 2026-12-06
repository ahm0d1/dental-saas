<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Concerns\HasUuids;
use Illuminate\Database\Eloquent\Model;

/**
 * A staff tag (e.g. "VIP", "متأخر في الدفع") that can be put on chats.
 *
 * @property string $id
 * @property string $tenant_id
 * @property string $name
 * @property string $color
 */
class WhatsappTag extends Model
{
    use HasUuids;

    protected $fillable = [
        'tenant_id',
        'name',
        'color',
    ];
}
