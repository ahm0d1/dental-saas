<?php

namespace App\Models;

use App\Models\Concerns\BelongsToTenant;
use Illuminate\Database\Eloquent\Concerns\HasUuids;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;
use Illuminate\Support\Carbon;

/**
 * Snapshot of a closing taken when its day was reopened (read-only history).
 *
 * @property string $id
 * @property string $tenant_id
 * @property Carbon $business_date
 * @property string $opening_cash
 * @property string $expected_cash
 * @property bool $auto_closed
 * @property string|null $closed_by
 * @property Carbon $closed_at
 * @property string|null $counted_cash
 * @property string|null $notes
 * @property string|null $counted_by
 * @property Carbon|null $counted_at
 * @property string|null $reviewed_by
 * @property Carbon|null $reviewed_at
 * @property string|null $review_note
 * @property string|null $reopened_by
 * @property Carbon $reopened_at
 * @property-read User|null $closedBy
 * @property-read User|null $countedBy
 * @property-read User|null $reviewedBy
 * @property-read User|null $reopenedBy
 */
class CashClosingRevision extends Model
{
    use BelongsToTenant, HasUuids;

    protected $fillable = [
        'business_date',
        'opening_cash',
        'expected_cash',
        'auto_closed',
        'closed_by',
        'closed_at',
        'counted_cash',
        'notes',
        'counted_by',
        'counted_at',
        'reviewed_by',
        'reviewed_at',
        'review_note',
        'reopened_by',
        'reopened_at',
    ];

    protected function casts(): array
    {
        return [
            'business_date' => 'date:Y-m-d',
            'opening_cash' => 'decimal:2',
            'expected_cash' => 'decimal:2',
            'counted_cash' => 'decimal:2',
            'auto_closed' => 'boolean',
            'closed_at' => 'datetime',
            'counted_at' => 'datetime',
            'reviewed_at' => 'datetime',
            'reopened_at' => 'datetime',
        ];
    }

    public static function snapshot(CashClosing $closing, ?User $reopenedBy): self
    {
        return self::query()->create([
            'business_date' => $closing->business_date->format('Y-m-d'),
            'opening_cash' => $closing->opening_cash,
            'expected_cash' => $closing->expected_cash,
            'auto_closed' => $closing->auto_closed,
            'closed_by' => $closing->closed_by,
            'closed_at' => $closing->closed_at,
            'counted_cash' => $closing->counted_cash,
            'notes' => $closing->notes,
            'counted_by' => $closing->counted_by,
            'counted_at' => $closing->counted_at,
            'reviewed_by' => $closing->reviewed_by,
            'reviewed_at' => $closing->reviewed_at,
            'review_note' => $closing->review_note,
            'reopened_by' => $reopenedBy?->id,
            'reopened_at' => now(),
        ]);
    }

    public function difference(): ?string
    {
        if ($this->counted_cash === null) {
            return null;
        }

        return bcsub((string) $this->counted_cash, (string) $this->expected_cash, 2);
    }

    /**
     * @return BelongsTo<User, $this>
     */
    public function closedBy(): BelongsTo
    {
        return $this->belongsTo(User::class, 'closed_by');
    }

    /**
     * @return BelongsTo<User, $this>
     */
    public function countedBy(): BelongsTo
    {
        return $this->belongsTo(User::class, 'counted_by');
    }

    /**
     * @return BelongsTo<User, $this>
     */
    public function reviewedBy(): BelongsTo
    {
        return $this->belongsTo(User::class, 'reviewed_by');
    }

    /**
     * @return BelongsTo<User, $this>
     */
    public function reopenedBy(): BelongsTo
    {
        return $this->belongsTo(User::class, 'reopened_by');
    }
}
