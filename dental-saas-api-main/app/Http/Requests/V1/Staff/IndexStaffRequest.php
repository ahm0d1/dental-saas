<?php

namespace App\Http\Requests\V1\Staff;

use App\Enums\UserRole;
use Illuminate\Foundation\Http\FormRequest;
use Illuminate\Validation\Rule;

class IndexStaffRequest extends FormRequest
{
    private const DEFAULT_PER_PAGE = 15;

    private const MAX_PER_PAGE = 50;

    public function authorize(): bool
    {
        return true;
    }

    public function rules(): array
    {
        return [
            'role' => ['sometimes', 'nullable', Rule::enum(UserRole::class)],
            // Query strings carry "true"/"false", which the boolean rule rejects.
            'is_active' => ['sometimes', 'nullable', Rule::in(['true', 'false', '1', '0'])],
            'search' => ['sometimes', 'nullable', 'string', 'max:255'],
            'per_page' => ['sometimes', 'integer', 'min:1'],
            'page' => ['sometimes', 'integer', 'min:1'],
        ];
    }

    /**
     * @return array{role?: string|null, is_active?: string|null, search?: string|null}
     */
    public function filters(): array
    {
        return $this->safe()->only(['role', 'is_active', 'search']);
    }

    /**
     * A larger page size is capped rather than rejected, as before.
     */
    public function perPage(): int
    {
        return min((int) $this->validated('per_page', self::DEFAULT_PER_PAGE), self::MAX_PER_PAGE);
    }
}
