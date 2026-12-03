<?php

namespace App\Models;

use App\Enums\ExpenseCategory;
use App\Enums\PaymentMethod;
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
 * @property ExpenseCategory|string $category
 * @property string $title
 * @property float $amount
 * @property PaymentMethod $method
 * @property Carbon $expense_date
 * @property string|null $created_by
 * @property string|null $notes
 * @property Carbon|null $created_at
 * @property-read User|null $creator
 */
class Expense extends Model
{
    use Auditable, BelongsToTenant, HasFactory, HasUuids, SoftDeletes;

    protected $fillable = [
        'category',
        'title',
        'amount',
        'method',
        'expense_date',
        'created_by',
        'notes',
    ];

    protected function casts(): array
    {
        return [
            'amount' => 'decimal:2',
            'expense_date' => 'date:Y-m-d',
            'category' => ExpenseCategory::class,
            'method' => PaymentMethod::class,
        ];
    }

    /**
     * The treasury day is stamped once, when the row is created. expense_date is the treasury day of an expense.
     */
    protected static function booted(): void
    {
        static::creating(function (self $model): void {
            $model->expense_date ??= app(BusinessDay::class)->forNewRow();
        });
    }

    public function creator(): BelongsTo
    {
        return $this->belongsTo(User::class, 'created_by');
    }
}
