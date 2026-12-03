<?php

namespace App\Http\Requests\V1\Waitlist;

use App\Enums\UserRole;
use App\Models\User;
use Illuminate\Foundation\Http\FormRequest;
use Illuminate\Validation\Rule;

class FindWaitlistMatchesRequest extends FormRequest
{
    public function authorize(): bool
    {
        return true;
    }

    public function rules(): array
    {
        return [
            'doctor_id' => [
                'required',
                'uuid',
                Rule::exists('users', 'id')->where(function ($query) {
                    User::constrainUsersWithClinicRole($query, (string) $this->user()->tenant_id, UserRole::DOCTOR->value);
                }),
            ],
            'date' => ['required', 'date_format:Y-m-d'],
            'time' => ['required', 'date_format:H:i'],
            'duration_minutes' => ['required', 'integer', 'min:5', 'max:120'],
            // The patient who just gave up this slot should not be offered it back.
            'exclude_patient_id' => ['sometimes', 'nullable', 'uuid'],
        ];
    }
}
