<?php

namespace App\Http\Requests\Admin;

use App\Enums\AppLocale;
use App\Http\Requests\Admin\Concerns\ValidatesClinicSubdomain;
use Illuminate\Contracts\Validation\ValidationRule;
use Illuminate\Validation\Rule;

class StoreClinicRequest extends AdminFormRequest
{
    use ValidatesClinicSubdomain;

    protected function prepareForValidation(): void
    {
        $this->normalizeSubdomainInput();
    }

    /**
     * @return array<string, ValidationRule|array<mixed>|string>
     */
    public function rules(): array
    {
        return [
            'name' => ['required', 'string', 'max:255'],
            'subdomain' => $this->newSubdomainRules(),
            'locale' => ['nullable', Rule::enum(AppLocale::class)],
        ];
    }

    /**
     * @return array<string, string>
     */
    public function messages(): array
    {
        return $this->subdomainMessages();
    }
}
