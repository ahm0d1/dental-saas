<?php

namespace App\Models;

use App\Models\Concerns\Auditable;
use App\Models\Concerns\BelongsToTenant;
use Illuminate\Database\Eloquent\Builder;
use Illuminate\Database\Eloquent\Concerns\HasUuids;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;
use Illuminate\Support\Carbon;

/**
 * Drawer handed from one person to the next during a day. Both sides count blind:
 * the one handing over (handed_cash vs expected_cash) and the one receiving
 * (received_cash vs received_expected, which adds what moved between the two counts).
 *
 * @property string $id
 * @property string $tenant_id
 * @property Carbon $business_date
 * @property string|null $handed_by
 * @property Carbon $handed_at
 * @property string $expected_cash
 * @property string $handed_cash
 * @property string|null $notes
 * @property string|null $received_by
 * @property Carbon|null $received_at
 * @property string|null $received_expected
 * @property string|null $received_cash
 * @property string|null $received_notes
 * @property string|null $reviewed_by
 * @property Carbon|null $reviewed_at
 * @property string|null $review_note
 * @property-read User|null $handedBy
 * @property-read User|null $receivedBy
 * @property-read User|null $reviewedBy
 */
class CashHandover extends Model
{
    use Auditable, BelongsToTenant, HasUuids;

    protected $fillable = [
        'business_date',
        'handed_by',
        'handed_at',
        'expected_cash',
        'handed_cash',
        'notes',
        'received_by',
        'received_at',
        'received_expected',
        'received_cash',
        'received_notes',
        'reviewed_by',
        'reviewed_at',
        'review_note',
    ];

    protected function casts(): array
    {
        return [
            'business_date' => 'date:Y-m-d',
            'handed_at' => 'datetime',
            'received_at' => 'datetime',
            'reviewed_at' => 'datetime',
            'expected_cash' => 'decimal:2',
            'handed_cash' => 'decimal:2',
            'received_expected' => 'decimal:2',
            'received_cash' => 'decimal:2',
        ];
    }

    /**
     * @param  Builder<CashHandover>  $query
     * @return Builder<CashHandover>
     */
    public function scopePendingOn(Builder $query, string $date): Builder
    {
        return $query->where('business_date', $date)->whereNull('received_at');
    }

    /**
     * The latest received hand-over of $date: its receiver holds the drawer now.
     *
     * @param  Builder<CashHandover>  $query
     * @return Builder<CashHandover>
     */
    public function scopeLastReceivedOn(Builder $query, string $date): Builder
    {
        return $query->where('business_date', $date)->whereNotNull('received_at')->orderByDesc('received_at');
    }

    /**
     * Either side counted a difference: the person handing over, or the person receiving.
     */
    public function hasDifference(): bool
    {
        if (bccomp((string) $this->handed_cash, (string) $this->expected_cash, 2) !== 0) {
            return true;
        }

        return $this->received_at !== null
            && bccomp((string) $this->received_cash, (string) $this->received_expected, 2) !== 0;
    }

    /**
     * @return BelongsTo<User, $this>
     */
    public function handedBy(): BelongsTo
    {
        return $this->belongsTo(User::class, 'handed_by');
    }

    /**
     * @return BelongsTo<User, $this>
     */
    public function receivedBy(): BelongsTo
    {
        return $this->belongsTo(User::class, 'received_by');
    }

    /**
     * @return BelongsTo<User, $this>
     */
    public function reviewedBy(): BelongsTo
    {
        return $this->belongsTo(User::class, 'reviewed_by');
    }
}
