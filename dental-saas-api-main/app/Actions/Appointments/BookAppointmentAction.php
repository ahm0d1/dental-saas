<?php

namespace App\Actions\Appointments;

use App\Enums\AppointmentStatus;
use App\Enums\AppointmentType;
use App\Models\Appointment;
use App\Models\User;
use App\Rules\AppointmentDoctorAvailable;
use App\Rules\AppointmentPatientAvailable;
use App\Services\AppointmentService;
use App\Services\PatientTreatmentService;
use App\Services\Scheduling\AvailabilityService;
use App\Services\Whatsapp\WhatsappBookingNotifier;
use Illuminate\Support\Carbon;
use Illuminate\Support\Facades\DB;
use Illuminate\Translation\PotentiallyTranslatedString;
use Illuminate\Validation\ValidationException;
use Illuminate\Validation\Validator;

class BookAppointmentAction
{
    public function __construct(
        private readonly AppointmentService $appointmentService,
        private readonly PatientTreatmentService $patientTreatmentService,
        private readonly AvailabilityService $availability,
        private readonly WhatsappBookingNotifier $whatsapp,
    ) {}

    /**
     * @param  array<string, mixed>  $data
     */
    public function execute(array $data, User $actor): Appointment
    {
        $data = $this->appointmentService->applyServiceDefaults($data);

        $validator = validator($data, []);
        $this->appendSlotErrors($validator, (string) $actor->tenant_id, $data);
        if ($validator->errors()->isNotEmpty()) {
            throw new ValidationException($validator);
        }

        $this->appointmentService->assertWithinClinicHours(
            Carbon::parse((string) $data['scheduled_at']),
            (int) $data['duration_minutes'],
        );

        $treatmentIds = $this->treatmentIdsForType($data, $data['patient_treatment_ids'] ?? []);
        unset($data['patient_treatment_ids']);

        $data['created_by'] = $actor->id;
        $data['status'] = AppointmentStatus::SCHEDULED;

        $tenantId = (string) $actor->tenant_id;

        // The treatment links are part of the booking: a link that fails (a
        // treatment of another patient) must not leave the appointment saved.
        $appointment = DB::transaction(function () use ($data, $tenantId, $treatmentIds, $actor): Appointment {
            $this->availability->assertAvailableAfterLock(
                tenantId: $tenantId,
                doctorId: (string) $data['doctor_id'],
                patientId: (string) $data['patient_id'],
                scheduledAt: Carbon::parse((string) $data['scheduled_at']),
                durationMinutes: (int) $data['duration_minutes'],
            );

            $appointment = Appointment::create($data);

            if ($treatmentIds !== []) {
                $this->patientTreatmentService->attachTreatmentsToAppointment(
                    $appointment->id,
                    $treatmentIds,
                    (string) $appointment->doctor_id,
                    $appointment->scheduled_at->toDateTimeString(),
                    (string) $actor->id,
                );
            }

            return $appointment;
        }, 3);

        $appointment->load([
            'patient',
            'doctor',
            'service:id,name_ar,name_en,category',
            'treatmentSessions.treatment.template',
            // total_price sums the teeth: load them here, not once per treatment.
            'treatmentSessions.treatment.teeth',
        ]);

        // Reception and waitlist bookings both get the 24-hour reminder. After commit,
        // so a waitlist booking that rolls back leaves nothing in the outbox.
        $appointmentId = (string) $appointment->id;
        DB::afterCommit(fn () => $this->whatsapp->onRescheduled($appointmentId));

        return $appointment;
    }

    /**
     * Same slot checks StoreAppointmentRequest used to run inline.
     *
     * @param  array<string, mixed>  $input
     */
    public function appendSlotErrors(Validator $validator, string $tenantId, array $input): void
    {
        if (! empty($input['scheduled_at']) && Carbon::parse((string) $input['scheduled_at'])->isPast()) {
            $validator->errors()->add('scheduled_at', 'The scheduled time must be in the future.');
        }

        if (
            $validator->errors()->has('doctor_id')
            || $validator->errors()->has('patient_id')
            || $validator->errors()->has('scheduled_at')
            || $validator->errors()->has('duration_minutes')
        ) {
            return;
        }

        $scheduledAt = Carbon::parse((string) $input['scheduled_at']);
        $durationMinutes = (int) $input['duration_minutes'];
        $doctorId = (string) $input['doctor_id'];

        $workingDayMessage = $this->availability->doctorWorkingDayViolation($scheduledAt, $doctorId);
        if ($workingDayMessage !== null) {
            $validator->errors()->add('scheduled_at', $workingDayMessage);

            return;
        }

        $doctorRule = new AppointmentDoctorAvailable(
            tenantId: $tenantId,
            doctorId: $doctorId,
            scheduledAt: $scheduledAt,
            durationMinutes: $durationMinutes,
        );

        if ($doctorConflictMessage = $doctorRule->conflictMessage()) {
            $validator->errors()->add('doctor_id', $doctorConflictMessage);

            return;
        }

        $patientRule = new AppointmentPatientAvailable(
            tenantId: $tenantId,
            patientId: (string) $input['patient_id'],
            scheduledAt: $scheduledAt,
            durationMinutes: $durationMinutes,
        );

        $patientRule->validate('patient_id', null, function (string $message) use ($validator): PotentiallyTranslatedString {
            $validator->errors()->add('patient_id', $message);

            return new PotentiallyTranslatedString($message, app('translator'));
        });

        $treatmentIds = $input['patient_treatment_ids'] ?? [];
        if ($treatmentIds === []) {
            return;
        }

        $typeValue = $input['appointment_type'] ?? AppointmentType::CONSULTATION->value;
        if ($typeValue instanceof AppointmentType) {
            $typeValue = $typeValue->value;
        }

        if ($typeValue !== AppointmentType::TREATMENT_VISIT->value) {
            $validator->errors()->add(
                'patient_treatment_ids',
                'Open treatments can only be linked to treatment appointments.'
            );
        }
    }

    /**
     * @param  array<string, mixed>  $data
     * @param  array<int, string>  $treatmentIds
     * @return array<int, string>
     */
    private function treatmentIdsForType(array $data, array $treatmentIds): array
    {
        $type = $data['appointment_type'] ?? AppointmentType::CONSULTATION;
        if ($type instanceof AppointmentType) {
            return $type === AppointmentType::TREATMENT_VISIT ? $treatmentIds : [];
        }

        return $type === AppointmentType::TREATMENT_VISIT->value ? $treatmentIds : [];
    }
}
