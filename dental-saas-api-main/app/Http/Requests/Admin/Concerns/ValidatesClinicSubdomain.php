<?php

namespace App\Http\Requests\Admin\Concerns;

use Closure;
use Illuminate\Support\Facades\DB;

/**
 * Clinic ID (subdomain) rules for new or changed values: lowercase letters,
 * numbers and single dashes, unique without regard to case.
 * Existing mixed-case values are left as they are.
 */
trait ValidatesClinicSubdomain
{
    protected function normalizeSubdomainInput(): void
    {
        $value = $this->input('subdomain');

        if (is_string($value)) {
            $this->merge(['subdomain' => strtolower(trim($value))]);
        }
    }

    /**
     * @return list<mixed>
     */
    protected function newSubdomainRules(?string $ignoreClinicId = null): array
    {
        return [
            'required',
            'string',
            'max:63',
            'regex:/^[a-z0-9]+(-[a-z0-9]+)*$/',
            function (string $attribute, mixed $value, Closure $fail) use ($ignoreClinicId): void {
                if (! is_string($value)) {
                    return;
                }

                $taken = DB::table('tenants')
                    ->whereRaw('lower(subdomain) = ?', [strtolower($value)])
                    ->when($ignoreClinicId !== null, fn ($query) => $query->where('id', '!=', $ignoreClinicId))
                    ->exists();

                if ($taken) {
                    $fail(__('clinic.subdomain.taken'));
                }
            },
        ];
    }

    /**
     * @return array<string, string>
     */
    protected function subdomainMessages(): array
    {
        return [
            'subdomain.regex' => __('clinic.subdomain.format'),
        ];
    }
}
