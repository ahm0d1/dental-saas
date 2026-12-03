<?php

namespace App\Models;

use App\Enums\BillingCycle;
use App\Enums\SubscriptionPlan;
use App\Enums\SubscriptionStatus;
use Illuminate\Database\Eloquent\Concerns\HasUuids;
use Illuminate\Database\Eloquent\Factories\HasFactory;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Support\Carbon;

/**
 * @property string $id
 * @property string $tenant_id
 * @property string $plan_type
 * @property string|null $amount
 * @property BillingCycle|null $billing_cycle
 * @property SubscriptionStatus $status
 * @property Carbon $start_date
 * @property Carbon $end_date
 * @property Carbon|null $marked_paid_at
 * @property string|null $notes
 */
class Subscription extends Model
{
    use HasFactory, HasUuids;

    protected $fillable = [
        'tenant_id',
        'plan_type',
        'amount',
        'billing_cycle',
        'status',
        'start_date',
        'end_date',
        'marked_paid_at',
        'notes',
    ];

    protected function casts(): array
    {
        return [
            'start_date' => 'date',
            'end_date' => 'date',
            'marked_paid_at' => 'datetime',
            'status' => SubscriptionStatus::class,
            'amount' => 'decimal:2',
            'billing_cycle' => BillingCycle::class,
        ];
    }

    /**
     * Null for older free-text plans.
     */
    public function plan(): ?SubscriptionPlan
    {
        return SubscriptionPlan::tryFrom($this->plan_type);
    }

    /**
     * Agreed price per month in piasters (yearly / 12, rounded), or null without a price.
     */
    public function monthlyAmountInPiasters(): ?int
    {
        if ($this->amount === null || $this->billing_cycle === null) {
            return null;
        }

        $piasters = (int) round(((float) $this->amount) * 100);

        return $this->billing_cycle === BillingCycle::YEARLY ? (int) round($piasters / 12) : $piasters;
    }

    public function tenant()
    {
        return $this->belongsTo(Tenant::class);
    }
}
