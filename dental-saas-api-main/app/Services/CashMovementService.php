<?php

namespace App\Services;

use App\Models\CashMovement;
use App\Models\User;
use App\Treasury\BusinessDay;
use App\Treasury\CashHandovers;
use Illuminate\Database\Eloquent\Collection;
use Illuminate\Support\Facades\DB;

class CashMovementService
{
    public function __construct(
        private readonly BusinessDay $businessDay,
        private readonly CashHandovers $handovers,
    ) {}

    /**
     * @return Collection<int, CashMovement>
     */
    public function forDay(string $date): Collection
    {
        return CashMovement::query()
            ->with('creator')
            ->where('business_date', $date)
            ->orderBy('created_at')
            ->orderBy('id')
            ->get();
    }

    /**
     * business_date is stamped by the model.
     *
     * @param  array{type: string, amount: mixed, notes?: string|null}  $data
     */
    public function create(array $data, User $actor): CashMovement
    {
        // In a transaction so the treasury lock taken while stamping the day holds until commit.
        $movement = DB::transaction(fn (): CashMovement => CashMovement::create([
            'type' => $data['type'],
            'amount' => $data['amount'],
            'notes' => $data['notes'] ?? null,
            'created_by' => $actor->id,
        ]));

        return $movement->load('creator');
    }

    public function delete(CashMovement $movement): void
    {
        DB::transaction(function () use ($movement): void {
            $date = $movement->business_date->format('Y-m-d');
            $this->businessDay->assertOpen($date);
            $movement->delete();
            $this->handovers->refreshExpected($date);
        });
    }
}
