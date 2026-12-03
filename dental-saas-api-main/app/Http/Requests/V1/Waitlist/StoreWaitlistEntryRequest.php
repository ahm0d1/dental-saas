<?php

namespace App\Http\Requests\V1\Waitlist;

use App\Http\Requests\V1\Waitlist\Concerns\ValidatesWaitlistEntryFields;
use Illuminate\Foundation\Http\FormRequest;

class StoreWaitlistEntryRequest extends FormRequest
{
    use ValidatesWaitlistEntryFields;

    public function authorize(): bool
    {
        return true;
    }

    protected function prepareForValidation(): void
    {
        $this->prepareWaitlistDurationDefault();
    }

    public function rules(): array
    {
        return $this->waitlistFieldRules(partial: false);
    }

    public function withValidator($validator): void
    {
        $this->validateWaitlistRange($validator);
    }

    /**
     * @return array<string, string>
     */
    public function messages(): array
    {
        return [
            'patient_id.unique' => __('waitlist.patient_already_waiting'),
        ];
    }
}
