<?php

namespace App\Services;

use App\Enums\PaymentMethod;
use App\Models\Expense;
use App\Treasury\BusinessDay;
use App\Treasury\CashHandovers;
use Illuminate\Contracts\Pagination\LengthAwarePaginator;
use Illuminate\Support\Facades\DB;

class ExpenseService
{
    public function __construct(
        private readonly BusinessDay $businessDay,
        private readonly CashHandovers $handovers,
    ) {}

    public function list(array $filters = [], int $perPage = 15): LengthAwarePaginator
    {
        $query = Expense::query()->with('creator');

        if (! empty($filters['category'])) {
            $query->where('category', $filters['category']);
        }

        if (! empty($filters['date_from'])) {
            $query->whereDate('expense_date', '>=', $filters['date_from']);
        }

        if (! empty($filters['date_to'])) {
            $query->whereDate('expense_date', '<=', $filters['date_to']);
        }

        return $query->latest('expense_date')->latest('created_at')->paginate($perPage);
    }

    /**
     * expense_date (the treasury day) is stamped by the model.
     */
    public function create(array $data, string $userId): Expense
    {
        // In a transaction so the treasury lock taken while stamping the day holds until commit.
        return DB::transaction(fn (): Expense => Expense::create([
            'category' => $data['category'],
            'title' => trim((string) ($data['title'] ?? '')),
            'amount' => (int) $data['amount'],
            'method' => $data['method'] ?? PaymentMethod::CASH,
            'notes' => $data['notes'] ?? null,
            'created_by' => $userId,
        ]));
    }

    public function delete(Expense $expense): bool
    {
        return DB::transaction(function () use ($expense): bool {
            $date = $expense->expense_date->format('Y-m-d');
            $this->businessDay->assertOpen($date);
            $deleted = (bool) $expense->delete();
            $this->handovers->refreshExpected($date);

            return $deleted;
        });
    }
}
