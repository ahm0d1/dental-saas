<?php

namespace App\Http\Requests\V1\Waitlist;

use App\Http\Requests\V1\Appointment\Concerns\AppendsAppointmentSlotErrors;
use App\Http\Requests\V1\Appointment\Concerns\DefinesNewAppointmentRules;
use App\Http\Requests\V1\Appointment\Concerns\ValidatesAppointmentService;
use App\Models\WaitlistEntry;
use Illuminate\Foundation\Http\FormRequest;

class BookWaitlistEntryRequest extends FormRequest
{
    use AppendsAppointmentSlotErrors, DefinesNewAppointmentRules, ValidatesAppointmentService;

    public function authorize(): bool
    {
        return true;
    }

    protected function prepareForValidation(): void
    {
        $entry = $this->route('entry');
        if ($entry instanceof WaitlistEntry) {
            $this->merge(['patient_id' => $entry->patient_id]);
        }

        $this->prepareNewAppointmentDefaults();
    }

    public function rules(): array
    {
        return $this->newAppointmentFieldRules();
    }
}
