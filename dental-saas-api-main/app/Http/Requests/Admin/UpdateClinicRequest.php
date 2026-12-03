<?php

namespace App\Http\Requests\Admin;

use App\Enums\AppLocale;
use App\Enums\ClinicModule;
use App\Http\Requests\Admin\Concerns\ValidatesClinicSubdomain;
use App\Models\Clinic;
use Illuminate\Contracts\Validation\ValidationRule;
use Illuminate\Validation\Rule;

class UpdateClinicRequest extends AdminFormRequest
{
    use ValidatesClinicSubdomain;

    protected function prepareForValidation(): void
    {
        if (! $this->has('subdomain')) {
            return;
        }

        if ($this->keepsCurrentSubdomain()) {
            $this->merge(['subdomain' => trim((string) $this->input('subdomain'))]);

            return;
        }

        $this->normalizeSubdomainInput();
    }

    /**
     * @return array<string, ValidationRule|array<mixed>|string>
     */
    public function rules(): array
    {
        $subdomain = $this->keepsCurrentSubdomain()
            ? ['sometimes', 'required', 'string']
            : ['sometimes', ...$this->newSubdomainRules($this->clinic()?->id)];

        return [
            'name' => ['sometimes', 'required', 'string', 'max:255'],
            'subdomain' => $subdomain,
            'locale' => ['sometimes', 'nullable', Rule::enum(AppLocale::class)],
            'disabled_modules' => ['sometimes', 'nullable', 'array'],
            'disabled_modules.*' => ['string', 'distinct', Rule::enum(ClinicModule::class)],
        ];
    }

    /**
     * @return array<string, string>
     */
    public function messages(): array
    {
        return $this->subdomainMessages();
    }

    /**
     * An unchanged value passes as is, so older mixed-case IDs keep working
     * when other settings are saved.
     */
    private function keepsCurrentSubdomain(): bool
    {
        $value = $this->input('subdomain');
        $clinic = $this->clinic();

        return is_string($value) && $clinic !== null && trim($value) === $clinic->subdomain;
    }

    private function clinic(): ?Clinic
    {
        $clinic = $this->route('clinic');

        return $clinic instanceof Clinic ? $clinic : null;
    }
}
