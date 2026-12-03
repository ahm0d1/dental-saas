<?php

namespace App\Http\Requests\V1\Appointment;

use App\Http\Requests\V1\Appointment\Concerns\AppendsAppointmentSlotErrors;
use App\Http\Requests\V1\Appointment\Concerns\DefinesNewAppointmentRules;
use App\Http\Requests\V1\Appointment\Concerns\ValidatesAppointmentService;
use Illuminate\Foundation\Http\FormRequest;

class StoreAppointmentRequest extends FormRequest
{
    use AppendsAppointmentSlotErrors, DefinesNewAppointmentRules, ValidatesAppointmentService;

    public function authorize(): bool
    {
        return true;
    }

    protected function prepareForValidation(): void
    {
        $this->prepareNewAppointmentDefaults();
    }

    public function rules(): array
    {
        return $this->newAppointmentFieldRules();
    }
}
