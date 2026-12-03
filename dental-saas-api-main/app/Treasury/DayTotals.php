<?php

namespace App\Treasury;

use App\Enums\CashMovementType;
use App\Enums\ExpenseCategory;
use App\Enums\PaymentMethod;

/**
 * Money that moved on one treasury day (or a range), as two-decimal strings.
 * Only the cash method and cash movements change the drawer; deductions are not money.
 */
final readonly class DayTotals
{
    /**
     * @param  array<string, string>  $payments  by PaymentMethod value
     * @param  array<string, string>  $refunds  by PaymentMethod value
     * @param  array<string, string>  $expenses  by PaymentMethod value
     * @param  array<string, string>  $expensesByCategory  by ExpenseCategory value
     * @param  array<string, string>  $movementsByType  by CashMovementType value
     */
    public function __construct(
        public array $payments,
        public array $refunds,
        public array $expenses,
        public array $expensesByCategory,
        public array $movementsByType,
        public string $deductions,
    ) {}

    public static function empty(): self
    {
        $methods = array_map(fn (PaymentMethod $method): string => $method->value, PaymentMethod::cases());

        return new self(
            self::zeros($methods),
            self::zeros($methods),
            self::zeros($methods),
            self::zeros(array_map(fn (ExpenseCategory $category): string => $category->value, ExpenseCategory::cases())),
            self::zeros(array_map(fn (CashMovementType $type): string => $type->value, CashMovementType::cases())),
            Money::ZERO,
        );
    }

    public function movementsIn(): string
    {
        return $this->movementsWhere(true);
    }

    public function movementsOut(): string
    {
        return $this->movementsWhere(false);
    }

    public function cashIn(): string
    {
        return bcadd($this->payments[PaymentMethod::CASH->value], $this->movementsIn(), 2);
    }

    public function cashOut(): string
    {
        return Money::sum([
            $this->refunds[PaymentMethod::CASH->value],
            $this->expenses[PaymentMethod::CASH->value],
            $this->movementsOut(),
        ]);
    }

    public function cashNet(): string
    {
        return bcsub($this->cashIn(), $this->cashOut(), 2);
    }

    public function paymentsTotal(): string
    {
        return Money::sum($this->payments);
    }

    public function refundsTotal(): string
    {
        return Money::sum($this->refunds);
    }

    public function expensesTotal(): string
    {
        return Money::sum($this->expenses);
    }

    public function plus(self $other): self
    {
        return new self(
            self::add($this->payments, $other->payments),
            self::add($this->refunds, $other->refunds),
            self::add($this->expenses, $other->expenses),
            self::add($this->expensesByCategory, $other->expensesByCategory),
            self::add($this->movementsByType, $other->movementsByType),
            bcadd($this->deductions, $other->deductions, 2),
        );
    }

    private function movementsWhere(bool $inflow): string
    {
        $total = Money::ZERO;

        foreach ($this->movementsByType as $type => $amount) {
            if (CashMovementType::from($type)->isInflow() === $inflow) {
                $total = bcadd($total, $amount, 2);
            }
        }

        return $total;
    }

    /**
     * @param  list<string>  $keys
     * @return array<string, string>
     */
    private static function zeros(array $keys): array
    {
        return array_fill_keys($keys, Money::ZERO);
    }

    /**
     * @param  array<string, string>  $left
     * @param  array<string, string>  $right
     * @return array<string, string>
     */
    private static function add(array $left, array $right): array
    {
        foreach ($right as $key => $amount) {
            $left[$key] = bcadd($left[$key] ?? Money::ZERO, $amount, 2);
        }

        return $left;
    }
}
