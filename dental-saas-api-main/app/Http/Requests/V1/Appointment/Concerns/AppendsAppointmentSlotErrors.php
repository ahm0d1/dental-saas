<?php

namespace App\Http\Requests\V1\Appointment\Concerns;

use App\Actions\Appointments\BookAppointmentAction;

trait AppendsAppointmentSlotErrors
{
    public function withValidator($validator): void
    {
        $validator->after(function ($validator): void {
            app(BookAppointmentAction::class)->appendSlotErrors(
                $validator,
                (string) $this->user()->tenant_id,
                $this->all(),
            );
        });
    }
}
