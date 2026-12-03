<?php

namespace App\Models;

use App\Models\Concerns\Auditable;
use App\Models\Concerns\BelongsToTenant;
use Illuminate\Database\Eloquent\Builder;
use Illuminate\Database\Eloquent\Concerns\HasUuids;
use Illuminate\Database\Eloquent\Factories\HasFactory;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;
use Illuminate\Support\Carbon;

/**
 * @property string $id
 * @property string $tenant_id
 * @property Carbon $business_date
 * @property string $opening_cash
 * @property string $expected_cash
 * @property bool $auto_closed
 * @property string|null $closed_by
 * @property Carbon $closed_at
 * @property string|null $counted_cash
 * @property string|null $count_expected_cash
 * @property string|null $notes
 * @property string|null $counted_by
 * @property Carbon|null $counted_at
 * @property Carbon|null $reopened_at
 * @property string|null $reviewed_by
 * @property Carbon|null $reviewed_at
 * @property string|null $review_note
 * @property-read User|null $closedBy
 * @property-read User|null $countedBy
 * @property-read User|null $reviewedBy
 */
class CashClosing extends Model
{
    use Auditable, BelongsToTenant, HasFactory, HasUuids;

    protected $fillable = [
        'business_date',
        'opening_cash',
        'expected_cash',
        'auto_closed',
        'closed_by',
        'closed_at',
        'counted_cash',
        'count_expected_cash',
        'notes',
        'counted_by',
        'counted_at',
        'reopened_at',
        'reviewed_by',
        'reviewed_at',
        'review_note',
    ];

    protected function casts(): array
    {
        return [
            'business_date' => 'date:Y-m-d',
            'opening_cash' => 'decimal:2',
            'expected_cash' => 'decimal:2',
            'counted_cash' => 'decimal:2',
            'count_expected_cash' => 'decimal:2',
            'auto_closed' => 'boolean',
            'closed_at' => 'datetime',
            'counted_at' => 'datetime',
            'reopened_at' => 'datetime',
            'reviewed_at' => 'datetime',
        ];
    }

    /**
     * Closings that still hold (not reopened).
     *
     * @param  Builder<CashClosing>  $query
     * @return Builder<CashClosing>
     */
    public function scopeActive(Builder $query): Builder
    {
        return $query->whereNull('reopened_at');
    }

    /**
     * Closed days still waiting for their cash count.
     *
     * @param  Builder<CashClosing>  $query
     * @return Builder<CashClosing>
     */
    public function scopePendingCount(Builder $query): Builder
    {
        return $query->whereNull('reopened_at')->whereNull('counted_cash');
    }

    /**
     * Cash the next day starts from: the count when recorded, otherwise the expected cash.
     */
    public function carriedCash(): string
    {
        return (string) ($this->counted_cash ?? $this->expected_cash);
    }

    public function difference(): ?string
    {
        if ($this->counted_cash === null) {
            return null;
        }

        return bcsub((string) $this->counted_cash, (string) $this->expected_cash, 2);
    }

    /**
     * The count was recorded and differs from the expected cash.
     */
    public function hasDifference(): bool
    {
        $difference = $this->difference();

        return $difference !== null && bccomp($difference, '0', 2) !== 0;
    }

    /**
     * Difference of the person who counted: against the cash they were answerable for since the
     * last hand-over (the whole day when there was none). Hand-over differences are not repeated here.
     */
    public function countDifference(): ?string
    {
        if ($this->counted_cash === null) {
            return null;
        }

        return bcsub((string) $this->counted_cash, $this->countExpectedCash(), 2);
    }

    /**
     * Counts recorded before the column existed fall back to the day's expected cash.
     */
    public function countExpectedCash(): string
    {
        return (string) ($this->count_expected_cash ?? $this->expected_cash);
    }

    public function hasCountDifference(): bool
    {
        $difference = $this->countDifference();

        return $difference !== null && bccomp($difference, '0', 2) !== 0;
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
}
