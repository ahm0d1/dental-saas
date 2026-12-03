<?php

namespace App\Http\Requests\V1\Auth;

use App\Enums\AppLocale;
use Illuminate\Foundation\Http\FormRequest;
use Illuminate\Support\Facades\Hash;
use Illuminate\Validation\Rule;
use Illuminate\Validation\Rules\Password;

class UpdateProfileRequest extends FormRequest
{
    public function authorize(): bool
    {
        return true;
    }

    public function rules(): array
    {
        $userId = $this->user()?->id;

        return [
            'name' => ['sometimes', 'required', 'string', 'max:255'],
            'email' => [
                'sometimes',
                'required',
                'email',
                'max:255',
                Rule::unique('users', 'email')->ignore($userId),
            ],
            'phone' => ['nullable', 'string', 'max:50'],
            'password' => ['sometimes', 'nullable', 'string', Password::defaults()],
            'current_password' => [
                Rule::requiredIf(fn (): bool => $this->changesCredentials()),
                'nullable',
                'string',
                function (string $attribute, mixed $value, \Closure $fail): void {
                    if (! Hash::check((string) $value, (string) $this->user()?->password_hash)) {
                        $fail(__('validation.current_password'));
                    }
                },
            ],
            'locale' => ['sometimes', 'nullable', Rule::enum(AppLocale::class)],
        ];
    }

    /**
     * A new password or a new email needs the current password.
     */
    private function changesCredentials(): bool
    {
        if ($this->filled('password')) {
            return true;
        }

        $email = $this->input('email');

        return is_string($email)
            && $email !== ''
            && strcasecmp($email, (string) $this->user()?->email) !== 0;
    }
}
