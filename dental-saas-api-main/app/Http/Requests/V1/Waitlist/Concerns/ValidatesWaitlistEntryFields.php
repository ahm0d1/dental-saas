<?php

namespace App\Http\Requests\V1\Waitlist\Concerns;

use App\Enums\UserRole;
use App\Enums\WaitlistStatus;
use App\Models\TreatmentTemplate;
use App\Models\User;
use App\Models\WaitlistEntry;
use Illuminate\Validation\Rule;
use Illuminate\Validation\Validator;

trait ValidatesWaitlistEntryFields
{
    /**
     * @return array<string, mixed>
     */
    protected function waitlistFieldRules(bool $partial): array
    {
        $presence = $partial ? 'sometimes' : 'required';
        $optional = $partial ? 'sometimes' : 'nullable';
        $today = WaitlistEntry::clinicToday();

        return [
            // An entry belongs to one patient for its whole life.
            'patient_id' => $partial
                ? ['prohibited']
                : [
                    'required',
                    Rule::exists('patients', 'id')->where(function ($query) {
                        $query->where('tenant_id', $this->user()->tenant_id);
                    }),
                    Rule::unique('waitlist_entries', 'patient_id')->where(function ($query) {
                        $query->where('tenant_id', $this->user()->tenant_id)
                            ->where('status', WaitlistStatus::WAITING->value);
                    }),
                ],
            'preferred_doctor_id' => [
                $optional,
                'nullable',
                'uuid',
                Rule::exists('users', 'id')->where(function ($query) {
                    User::constrainUsersWithClinicRole($query, (string) $this->user()->tenant_id, UserRole::DOCTOR->value);
                }),
            ],
            'treatment_template_id' => [
                $optional,
                'nullable',
                'uuid',
                Rule::exists('treatment_templates', 'id')->where(function ($query) {
                    $query->where('tenant_id', $this->user()->tenant_id)
                        ->where('is_active', true);
                }),
            ],
            'date_from' => [$presence, 'date_format:Y-m-d', 'after_or_equal:'.$today],
            'date_to' => [$optional, 'nullable', 'date_format:Y-m-d', 'after_or_equal:'.$today],
            'time_from' => [$optional, 'nullable', 'date_format:H:i', 'required_with:time_to'],
            'time_to' => [$optional, 'nullable', 'date_format:H:i', 'required_with:time_from'],
            'duration_minutes' => $partial
                ? ['sometimes', 'integer', 'min:5', 'max:120']
                : ['nullable', 'integer', 'min:5', 'max:120', 'required_without:treatment_template_id'],
            'notes' => [$optional, 'nullable', 'string'],
            'status' => ['prohibited'],
        ];
    }

    protected function prepareWaitlistDurationDefault(): void
    {
        if (! $this->filled('treatment_template_id') || $this->filled('duration_minutes')) {
            return;
        }

        $template = TreatmentTemplate::query()->find($this->input('treatment_template_id'));
        if ($template !== null) {
            $this->merge(['duration_minutes' => $template->estimated_duration_minutes]);
        }
    }

    /**
     * Cross-field checks on the values the entry will end up with,
     * so a partial update is checked against what is already saved.
     */
    protected function validateWaitlistRange(Validator $validator): void
    {
        $validator->after(function (Validator $validator): void {
            if ($validator->errors()->hasAny(['date_from', 'date_to', 'time_from', 'time_to', 'duration_minutes'])) {
                return;
            }

            $entry = $this->route('entry');
            $entry = $entry instanceof WaitlistEntry ? $entry : null;

            $dateFrom = $this->exists('date_from') ? $this->input('date_from') : $entry?->date_from?->toDateString();
            $dateTo = $this->exists('date_to') ? $this->input('date_to') : $entry?->date_to?->toDateString();
            if ($dateFrom !== null && $dateTo !== null && $dateTo < $dateFrom) {
                $validator->errors()->add('date_to', __('waitlist.date_to_before_date_from'));
            }

            $timeFrom = $this->exists('time_from') ? $this->input('time_from') : $entry?->time_from;
            $timeTo = $this->exists('time_to') ? $this->input('time_to') : $entry?->time_to;
            if (($timeFrom === null) !== ($timeTo === null)) {
                $validator->errors()->add($timeFrom === null ? 'time_from' : 'time_to', __('waitlist.time_window_incomplete'));

                return;
            }

            if ($timeFrom === null) {
                return;
            }

            $window = $this->toMinutes((string) $timeTo) - $this->toMinutes((string) $timeFrom);
            if ($window <= 0) {
                $validator->errors()->add('time_to', __('waitlist.time_to_not_after_time_from'));

                return;
            }

            $duration = $this->filled('duration_minutes')
                ? (int) $this->input('duration_minutes')
                : $entry?->duration_minutes;
            if ($duration !== null && $window < $duration) {
                $validator->errors()->add('time_to', __('waitlist.window_shorter_than_duration'));
            }
        });
    }

    private function toMinutes(string $clock): int
    {
        [$hours, $minutes] = array_map('intval', explode(':', substr($clock, 0, 5)));

        return $hours * 60 + $minutes;
    }
}
