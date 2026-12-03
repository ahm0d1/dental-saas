<?php

namespace App\Models;

use App\Enums\CashMovementType;
use App\Models\Concerns\Auditable;
use App\Models\Concerns\BelongsToTenant;
use App\Treasury\BusinessDay;
use Illuminate\Database\Eloquent\Concerns\HasUuids;
use Illuminate\Database\Eloquent\Factories\HasFactory;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;
use Illuminate\Database\Eloquent\SoftDeletes;
use Illuminate\Support\Carbon;

/**
 * @property string $id
 * @property string $tenant_id
 * @property Carbon $business_date
 * @property CashMovementType $type
 * @property string $amount
 * @property string|null $notes
 * @property string|null $created_by
 * @property Carbon|null $created_at
 * @property-read User|null $creator
 */
class CashMovement extends Model
{
    use Auditable, BelongsToTenant, HasFactory, HasUuids, SoftDeletes;

    protected $fillable = [
        'type',
        'amount',
        'notes',
        'created_by',
    ];

    protected function casts(): array
    {
        return [
            'type' => CashMovementType::class,
            'amount' => 'decimal:2',
            'business_date' => 'date:Y-m-d',
        ];
    }

    /**
     * The treasury day is stamped once, when the row is created. It is not mass assignable.
     */
    protected static function booted(): void
    {
        static::creating(function (self $model): void {
            $model->business_date ??= app(BusinessDay::class)->forNewRow();
        });
    }

    /**
     * @return BelongsTo<User, $this>
     */
    public function creator(): BelongsTo
    {
        return $this->belongsTo(User::class, 'created_by');
    }
}
