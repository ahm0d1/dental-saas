<?php

namespace App\Http\Requests\V1\Staff;

use App\Enums\AppLocale;
use App\Enums\UserRole;
use App\Support\WorkingDay;
use Illuminate\Foundation\Http\FormRequest;
use Illuminate\Validation\Rule;
use Illuminate\Validation\Rules\Password;

class UpdateStaffRequest extends FormRequest
{
    public function authorize(): bool
    {
        return true;
    }

    public function rules(): array
    {
        return [
            'name' => ['sometimes', 'required', 'string', 'max:255'],
            'email' => ['sometimes', 'required', 'email', 'max:255', Rule::unique('users', 'email')->ignore($this->route('user'))],
            'phone' => ['nullable', 'string', 'max:50'],
            'password' => ['sometimes', 'nullable', 'string', Password::defaults()],
            'role' => ['sometimes', 'required', Rule::in([
                UserRole::DOCTOR->value,
                UserRole::RECEPTIONIST->value,
            ])],
            'locale' => ['nullable', Rule::enum(AppLocale::class)],
            'working_days' => ['nullable', 'array', 'min:1'],
            'working_days.*' => ['string', Rule::in(WorkingDay::values())],
        ];
    }
}
