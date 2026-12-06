<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Concerns\HasUuids;
use Illuminate\Database\Eloquent\Model;

/**
 * A saved reply staff can drop into the composer with one click.
 *
 * @property string $id
 * @property string $tenant_id
 * @property string $title
 * @property string $body
 * @property int $sort_order
 */
class WhatsappQuickReply extends Model
{
    use HasUuids;

    protected $fillable = [
        'tenant_id',
        'title',
        'body',
        'sort_order',
    ];

    protected function casts(): array
    {
        return [
            'sort_order' => 'integer',
        ];
    }
}
