<?php

namespace App\Http\Requests\V1\Treasury;

use App\Enums\CashMovementType;
use App\Models\User;
use App\Support\Roles\ClinicPermissionGate;
use App\Support\Validation\MoneyAmountRules;
use Illuminate\Foundation\Http\FormRequest;
use Illuminate\Validation\Rule;

/**
 * Authorization is on the route (CashMovementPolicy::create).
 */
class StoreCashMovementRequest extends FormRequest
{
    /**
     * cashMovement:create is checked on the route. Cash going out also needs cashMovement:withdraw.
     */
    public function authorize(): bool
    {
        $type = $this->type();

        return $type === null || $type->isInflow()
            || app(ClinicPermissionGate::class)->allows($this->actor(), 'cashMovement:withdraw');
    }

    public function rules(): array
    {
        return [
            'type' => ['required', 'string', Rule::enum(CashMovementType::class)],
            'amount' => ['required', ...MoneyAmountRules::twoDecimalBase(), 'min:0.01'],
            'notes' => [Rule::requiredIf(fn (): bool => $this->type()?->requiresNotes() === true), 'nullable', 'string', 'max:500'],
        ];
    }

    private function type(): ?CashMovementType
    {
        $type = $this->input('type');

        return is_string($type) ? CashMovementType::tryFrom($type) : null;
    }

    private function actor(): User
    {
        /** @var User $user */
        $user = $this->user();

        return $user;
    }
}
