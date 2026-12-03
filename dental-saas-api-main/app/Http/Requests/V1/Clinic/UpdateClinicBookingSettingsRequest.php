<?php

namespace App\Http\Requests\V1\Clinic;

use App\Enums\UserRole;
use App\Models\ClinicVisitType;
use App\Models\User;
use Closure;
use Illuminate\Foundation\Http\FormRequest;
use Illuminate\Support\Facades\DB;
use Illuminate\Validation\Rule;

class UpdateClinicBookingSettingsRequest extends FormRequest
{
    /**
     * @var list<string>
     */
    public const RESERVED_SLUGS = [
        'admin', 'api', 'app', 'assets', 'auth', 'book', 'booking', 'calendar',
        'clinic', 'clinics', 'login', 'manage', 'patients', 'public', 'signin',
        'signup', 'staff', 'static', 'wallet', 'webhook', 'webhooks', 'whatsapp', 'www',
    ];

    public function authorize(): bool
    {
        return true;
    }

    /**
     * @return array<string, mixed>
     */
    public function rules(): array
    {
        return [
            'slug' => ['sometimes', 'nullable', 'string', 'max:63', 'regex:/^[a-z0-9]+(-[a-z0-9]+)*$/'],
            'online_booking_enabled' => ['sometimes', 'boolean'],
            'whatsapp_enabled' => ['sometimes', 'boolean'],
            'public_name' => ['sometimes', 'nullable', 'string', 'max:120'],
            'contact_phone' => ['sometimes', 'nullable', 'string', 'max:32'],
            'timezone' => ['sometimes', 'string', function (string $attribute, mixed $value, Closure $fail): void {
                if (! is_string($value) || ! in_array($value, timezone_identifiers_list(), true)) {
                    $fail('The timezone is not recognized.');
                }
            }],
            'min_notice_minutes' => ['sometimes', 'integer', 'min:0', 'max:10080'],
            'max_horizon_days' => ['sometimes', 'integer', 'min:1', 'max:365'],
            'reschedule_hold_working_minutes' => ['sometimes', 'integer', 'min:5', 'max:480'],
            'temp_hold_minutes' => ['sometimes', 'integer', 'min:1', 'max:30'],
            'self_cancel_cutoff_hours' => ['sometimes', 'integer', 'min:0', 'max:168'],
            'max_active_upcoming_per_phone' => ['sometimes', 'integer', 'min:1', 'max:5'],
            'max_pending_per_phone' => ['sometimes', 'integer', 'min:1', 'max:5'],
            'online_slot_minutes' => ['sometimes', 'integer', 'min:5', 'max:240'],
            'allow_reschedule_any_doctor' => ['sometimes', 'boolean'],
            'visit_types' => ['sometimes', 'array'],
            'visit_types.*.key' => ['required', 'string', Rule::in(ClinicVisitType::KEYS)],
            'visit_types.*.duration_minutes' => ['required', 'integer', 'min:5', 'max:240'],
            'visit_types.*.enabled_online' => ['required', 'boolean'],
            'doctors' => ['sometimes', 'array'],
            'doctors.*.id' => ['required', 'uuid', Rule::exists('users', 'id')->where(function ($query) {
                $query->where('tenant_id', $this->user()->tenant_id);
                User::constrainUsersWithClinicRole($query, (string) $this->user()->tenant_id, UserRole::DOCTOR->value);
            })],
            'doctors.*.accepts_online_booking' => ['required', 'boolean'],
        ];
    }

    public function withValidator($validator): void
    {
        $validator->after(function ($validator): void {
            $payload = $this->isJson() ? $this->json()->all() : $this->all();
            $allowed = [];
            foreach (array_keys($this->rules()) as $key) {
                $allowed[explode('.', (string) $key)[0]] = true;
            }
            foreach (array_diff(array_keys($payload), array_keys($allowed)) as $field) {
                $validator->errors()->add((string) $field, 'This field is not allowed.');
            }

            if (! $this->exists('slug') || $this->input('slug') === null || $this->input('slug') === '') {
                return;
            }

            $slug = strtolower((string) $this->input('slug'));
            if (in_array($slug, self::RESERVED_SLUGS, true)) {
                $validator->errors()->add('slug', 'This booking address is reserved.');

                return;
            }

            $tenantId = (string) $this->user()->tenant_id;
            $taken = DB::table('clinic_booking_settings')
                ->whereRaw('lower(slug) = ?', [$slug])
                ->where('tenant_id', '!=', $tenantId)
                ->exists()
                || DB::table('clinic_booking_slug_history')
                    ->whereRaw('lower(slug) = ?', [$slug])
                    ->exists();

            if ($taken) {
                $validator->errors()->add('slug', 'This booking address is already used.');
            }
        });
    }

    protected function prepareForValidation(): void
    {
        if (is_string($this->input('slug'))) {
            $this->merge(['slug' => strtolower(trim($this->input('slug')))]);
        }
    }
}
