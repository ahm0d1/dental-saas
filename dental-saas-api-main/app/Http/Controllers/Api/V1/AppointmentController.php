<?php

namespace App\Http\Controllers\Api\V1;

use App\Actions\Appointments\BookAppointmentAction;
use App\Billing\Queries\VisitBillingReader;
use App\Enums\AppointmentStatus;
use App\Enums\AppointmentType;
use App\Enums\TreatmentSessionStatus;
use App\Enums\UserRole;
use App\Events\PatientCheckedIn;
use App\Events\PatientReassigned;
use App\Http\Controllers\Controller;
use App\Http\Requests\V1\Appointment\StoreAppointmentRequest;
use App\Http\Requests\V1\Appointment\UpdateAppointmentRequest;
use App\Http\Requests\V1\Appointment\UpdateAppointmentStatusRequest;
use App\Http\Resources\V1\AppointmentDetailResource;
use App\Http\Resources\V1\AppointmentResource;
use App\Http\Resources\V1\UnresolvedAppointmentResource;
use App\Http\Resources\V1\WaitlistEntryResource;
use App\Models\Appointment;
use App\Models\User;
use App\Models\WaitlistEntry;
use App\Models\WhatsappMessage;
use App\Services\AppointmentService;
use App\Services\InvoiceService;
use App\Services\PatientTreatmentService;
use App\Services\Scheduling\AvailabilityService;
use App\Services\Scheduling\BookingLifecycleService;
use App\Services\Scheduling\PhoneDayBookingLimit;
use App\Services\Waitlist\WaitlistRequeueService;
use App\Services\Whatsapp\WhatsappBookingNotifier;
use App\Traits\ApiResponse;
use Illuminate\Foundation\Auth\Access\AuthorizesRequests;
use Illuminate\Http\Request;
use Illuminate\Support\Carbon;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Log;
use Illuminate\Validation\Rule;
use Illuminate\Validation\ValidationException;

class AppointmentController extends Controller
{
    use ApiResponse, AuthorizesRequests;

    public function __construct(
        private readonly PatientTreatmentService $patientTreatmentService,
        private readonly AppointmentService $appointmentService,
        private readonly InvoiceService $invoiceService,
        private readonly BookAppointmentAction $bookAppointment,
        private readonly WaitlistRequeueService $waitlistRequeue,
        private readonly AvailabilityService $availability,
        private readonly BookingLifecycleService $bookings,
    ) {}

    public function index(Request $request)
    {
        $this->authorize('viewAny', Appointment::class);

        $query = Appointment::query()->with([
            'patient',
            'doctor',
            'service:id,name_ar,name_en,category',
            'treatmentSessions.treatment.template',
        ]);

        if ($request->filled('patient_id')) {
            $query->where('patient_id', $request->input('patient_id'));
        }

        if ($request->filled('doctor_id')) {
            $query->where('doctor_id', $request->input('doctor_id'));
        }

        if ($request->filled('status')) {
            $query->where('status', $request->input('status'));
        }

        if ($request->filled('date_from')) {
            $query->where('scheduled_at', '>=', $request->input('date_from'));
        }

        if ($request->filled('date_to')) {
            $query->where('scheduled_at', '<=', $request->input('date_to'));
        }

        if ($request->filled('checked_in_from')) {
            $query->where('checked_in_at', '>=', $request->input('checked_in_from'));
        }

        if ($request->filled('checked_in_to')) {
            $query->where('checked_in_at', '<=', $request->input('checked_in_to'));
        }

        if ($request->filled('started_from')) {
            $query->where('started_at', '>=', $request->input('started_from'));
        }

        if ($request->filled('started_to')) {
            $query->where('started_at', '<=', $request->input('started_to'));
        }

        if ($request->filled('sort')) {
            $request->validate([
                'sort' => ['required', 'string', Rule::in([
                    'scheduled_at',
                    '-scheduled_at',
                    'checked_in_at',
                    '-checked_in_at',
                ])],
            ]);

            $sort = $request->input('sort');
            if ($sort === 'scheduled_at') {
                $query->orderBy('scheduled_at');
            } elseif ($sort === '-scheduled_at') {
                $query->orderByDesc('scheduled_at');
            } elseif ($sort === 'checked_in_at') {
                $query->orderByRaw('checked_in_at ASC NULLS LAST');
            } else {
                $query->orderByRaw('checked_in_at DESC NULLS LAST');
            }
        } else {
            $query->latest('scheduled_at');
        }

        $perPage = min(max((int) $request->input('per_page', 15), 1), 100);
        $appointments = $query->paginate($perPage);

        return $this->paginatedResponse(AppointmentResource::collection($appointments));
    }

    public function unresolved(Request $request)
    {
        $this->authorize('viewUnresolved', Appointment::class);

        $startOfToday = now()->startOfDay();

        $query = Appointment::query()
            ->with(['patient', 'doctor'])
            ->whereIn('status', [AppointmentStatus::CHECKED_IN, AppointmentStatus::IN_PROGRESS])
            ->where('scheduled_at', '<', $startOfToday);

        $user = $request->user();
        if ($user->hasClinicRole(UserRole::DOCTOR) && ! $user->isOwner()) {
            $query->where('doctor_id', $user->id);
        }

        $query->orderBy('scheduled_at');

        $perPage = min(max((int) $request->input('per_page', 15), 1), 100);
        $appointments = $query->paginate($perPage);

        return $this->paginatedResponse(
            UnresolvedAppointmentResource::collection($appointments),
            'Unresolved appointments retrieved successfully.'
        );
    }

    public function store(StoreAppointmentRequest $request)
    {
        $this->authorize('create', Appointment::class);

        /** @var User $actor */
        $actor = $request->user();
        $appointment = $this->bookAppointment->execute($request->validated(), $actor);

        return $this->successResponse(
            new AppointmentResource($appointment),
            'Appointment created successfully.',
            201
        );
    }

    public function show(Appointment $appointment, VisitBillingReader $visitBilling)
    {
        $this->authorize('view', $appointment);

        $appointment->load([
            'patient',
            'doctor',
            'service:id,name_ar,name_en,category',
            'treatmentSessions.treatment.template',
            'treatmentSessions.treatment.teeth',
            'whatsappMessages',
        ]);

        return $this->successResponse(
            new AppointmentDetailResource($appointment, $visitBilling->forAppointment($appointment))
        );
    }

    public function sameDayNotice(Request $request, PhoneDayBookingLimit $limits)
    {
        $this->authorize('viewAny', Appointment::class);
        $data = $request->validate([
            'patient_id' => ['required', 'uuid'],
            'on' => ['required', 'date'],
            'except' => ['nullable', 'uuid'],
        ]);

        return $this->successResponse([
            'times' => $limits->patientTimes($data['patient_id'], $data['on'], $data['except'] ?? null),
        ]);
    }

    public function resendWhatsapp(Appointment $appointment, WhatsappMessage $message)
    {
        $this->authorize('update', $appointment);
        if ($message->appointment_id !== $appointment->id || $message->tenant_id !== $appointment->tenant_id) {
            abort(404);
        }
        if ($message->status !== 'failed') {
            throw ValidationException::withMessages([
                'status' => [__('errors.invalid')],
            ]);
        }

        // Back into the outbox; whatsapp:dispatch-due sends it within a minute or two.
        $message->forceFill([
            'status' => 'queued',
            'skip_reason' => null,
            'error' => null,
            'scheduled_at' => null,
        ])->save();

        return $this->successResponse([
            'id' => $message->id,
            'type' => $message->type,
            'status' => $message->status,
            'skip_reason' => $message->skip_reason,
        ]);
    }

    public function update(UpdateAppointmentRequest $request, Appointment $appointment)
    {
        $this->authorize('update', $appointment);

        $validated = $request->validated();
        $previousStart = $appointment->scheduled_at->copy();
        $data = $this->appointmentService->applyServiceDefaults($validated);
        $submittedTreatmentIds = array_key_exists('patient_treatment_ids', $data)
            ? $data['patient_treatment_ids']
            : null;
        unset($data['patient_treatment_ids']);

        if (array_key_exists('patient_id', $data)
            && (string) $data['patient_id'] !== (string) $appointment->patient_id
            && ($appointment->treatmentSessions()->exists() || $appointment->invoices()->exists())) {
            throw ValidationException::withMessages([
                'patient_id' => 'Cannot change the patient of an appointment that has sessions or invoices.',
            ]);
        }

        if ($this->appointmentService->shouldValidateClinicHoursOnUpdate($validated, $appointment)) {
            $scheduledAt = array_key_exists('scheduled_at', $data)
                ? Carbon::parse($data['scheduled_at'])
                : $appointment->scheduled_at->copy();
            $duration = array_key_exists('duration_minutes', $data)
                ? (int) $data['duration_minutes']
                : (int) $appointment->duration_minutes;

            $this->appointmentService->assertWithinClinicHours($scheduledAt, $duration);
        }

        $slotChanged = array_key_exists('scheduled_at', $data)
            || array_key_exists('duration_minutes', $data)
            || array_key_exists('doctor_id', $data);

        $persist = function () use ($appointment, $data, $submittedTreatmentIds, $request): void {
            $appointment->update($data);

            if (! is_array($submittedTreatmentIds)) {
                return;
            }

            $treatmentIds = $this->treatmentIdsForType(
                ['appointment_type' => $data['appointment_type'] ?? $appointment->appointment_type],
                $submittedTreatmentIds
            );
            $this->patientTreatmentService->attachTreatmentsToAppointment(
                $appointment->id,
                $treatmentIds,
                (string) $appointment->doctor_id,
                $appointment->scheduled_at->toDateTimeString(),
                (string) $request->user()->id
            );
        };

        if ($slotChanged && $appointment->doctor_id !== null) {
            $scheduledAt = array_key_exists('scheduled_at', $data)
                ? Carbon::parse($data['scheduled_at'])
                : $appointment->scheduled_at->copy();
            $duration = array_key_exists('duration_minutes', $data)
                ? (int) $data['duration_minutes']
                : (int) $appointment->duration_minutes;
            $doctorId = (string) (array_key_exists('doctor_id', $data) ? $data['doctor_id'] : $appointment->doctor_id);
            $patientId = (string) (array_key_exists('patient_id', $data) ? $data['patient_id'] : $appointment->patient_id);

            DB::transaction(function () use ($persist, $request, $doctorId, $patientId, $scheduledAt, $duration, $appointment): void {
                $this->availability->assertAvailableAfterLock(
                    tenantId: (string) $request->user()->tenant_id,
                    doctorId: $doctorId,
                    patientId: $patientId,
                    scheduledAt: $scheduledAt,
                    durationMinutes: $duration,
                    ignoreAppointmentId: $appointment->id,
                );
                $persist();
            });
        } else {
            $persist();
        }

        if ($slotChanged && $appointment->status === AppointmentStatus::PENDING_CONFIRMATION) {
            $this->bookings->recomputePendingExpiry($appointment->refresh());
        }

        $appointment->refresh();
        if (
            array_key_exists('scheduled_at', $data)
            && ! $appointment->scheduled_at->equalTo($previousStart)
        ) {
            app(WhatsappBookingNotifier::class)->onRescheduled((string) $appointment->id);
        }

        $appointment->load(['patient', 'doctor', 'service:id,name_ar,name_en,category', 'treatmentSessions.treatment.template']);

        return $this->successResponse(
            new AppointmentResource($appointment),
            'Appointment updated successfully.'
        );
    }

    public function destroy(Appointment $appointment)
    {
        $this->authorize('delete', $appointment);

        $appointmentId = (string) $appointment->id;
        $requeued = DB::transaction(function () use ($appointment): ?WaitlistEntry {
            $requeued = $this->waitlistRequeue->releaseAppointment($appointment);
            $appointment->delete();

            return $requeued;
        });
        app(WhatsappBookingNotifier::class)->onCancelled($appointmentId);

        return $this->successResponse([
            'requeued_waitlist_entry' => $this->requeuedEntryResource($requeued),
        ], 'Appointment deleted successfully.');
    }

    public function updateStatus(UpdateAppointmentStatusRequest $request, Appointment $appointment)
    {
        $data = $request->validated();
        $newStatus = AppointmentStatus::from($data['status']);

        if ($appointment->status === AppointmentStatus::PENDING_CONFIRMATION) {
            throw ValidationException::withMessages([
                'status' => [__('errors.booking_use_requests')],
            ]);
        }

        if ($appointment->status === $newStatus) {
            $previousDoctorId = (string) $appointment->doctor_id;
            $doctorChanged = false;
            if (isset($data['doctor_id']) && $data['doctor_id'] !== $appointment->doctor_id) {
                $this->authorize('updateStatusRole', [$appointment, $newStatus]);

                if ($appointment->booked_doctor_id === null && $appointment->doctor_id !== null) {
                    $appointment->booked_doctor_id = $appointment->doctor_id;
                }
                $appointment->doctor_id = $data['doctor_id'];
                $doctorChanged = true;

                DB::transaction(function () use ($appointment): void {
                    $this->availability->assertAvailableAfterLock(
                        tenantId: (string) $appointment->tenant_id,
                        doctorId: (string) $appointment->doctor_id,
                        patientId: (string) $appointment->patient_id,
                        scheduledAt: $appointment->scheduled_at->copy(),
                        durationMinutes: (int) $appointment->duration_minutes,
                        ignoreAppointmentId: $appointment->id,
                    );
                    $appointment->save();

                    $this->patientTreatmentService->syncSessionDentistsFromAppointmentDoctor(
                        $appointment->id,
                        (string) $appointment->doctor_id
                    );
                });
            }

            $appointment->load(['patient', 'doctor', 'service:id,name_ar,name_en,category', 'treatmentSessions.treatment.template']);

            if ($doctorChanged && $appointment->status === AppointmentStatus::CHECKED_IN) {
                $this->dispatchCheckedInDoctorReassignmentBroadcasts($appointment, $previousDoctorId);
            }

            return $this->successResponse(
                new AppointmentResource($appointment),
                'Appointment status updated successfully.'
            );
        }

        $this->authorize('updateStatusRole', [$appointment, $newStatus]);

        if (! $appointment->status->canTransitionTo($newStatus)) {
            $from = $appointment->status->value;
            $to = $newStatus->value;

            $message = __('errors.appointment_invalid_status_transition', ['from' => $from, 'to' => $to]);

            return $this->errorResponse(
                $message,
                422,
                ['status' => [$message]]
            );
        }

        $previousStatus = $appointment->status;
        $transitionAt = now();

        $appointment->status = $newStatus;

        if ($newStatus === AppointmentStatus::CHECKED_IN) {
            $appointment->checked_in_at = $transitionAt;
        } elseif ($newStatus === AppointmentStatus::IN_PROGRESS) {
            $appointment->started_at = $transitionAt;
        } elseif ($newStatus === AppointmentStatus::COMPLETED) {
            $appointment->completed_at = $transitionAt;
        } elseif ($newStatus === AppointmentStatus::CANCELLED) {
            $appointment->cancelled_at = $appointment->cancelled_at ?? $transitionAt;
            $appointment->cancelled_by_type = $appointment->cancelled_by_type ?? 'staff';
        }

        $doctorChanged = false;
        if (isset($data['doctor_id']) && $data['doctor_id'] !== $appointment->doctor_id) {
            if ($appointment->booked_doctor_id === null && $appointment->doctor_id !== null) {
                $appointment->booked_doctor_id = $appointment->doctor_id;
            }
            $appointment->doctor_id = $data['doctor_id'];
            $doctorChanged = true;
        }

        /** @var User $actor */
        $actor = $request->user();

        $requeued = null;

        DB::transaction(function () use ($appointment, $doctorChanged, $newStatus, $previousStatus, $actor, &$requeued): void {
            if ($doctorChanged && $appointment->doctor_id !== null) {
                $checkInReassignment = $newStatus === AppointmentStatus::CHECKED_IN
                    && in_array($previousStatus, [AppointmentStatus::SCHEDULED, AppointmentStatus::CHECKED_IN], true);

                $this->availability->assertAvailableAfterLock(
                    tenantId: (string) $appointment->tenant_id,
                    doctorId: (string) $appointment->doctor_id,
                    patientId: (string) $appointment->patient_id,
                    scheduledAt: $appointment->scheduled_at->copy(),
                    durationMinutes: (int) $appointment->duration_minutes,
                    ignoreAppointmentId: $appointment->id,
                    checkDoctorAppointments: ! $checkInReassignment,
                );
            }

            $appointment->save();

            if ($newStatus === AppointmentStatus::CANCELLED && $appointment->source === 'portal') {
                try {
                    DB::transaction(function () use ($appointment): void {
                        app(WhatsappBookingNotifier::class)->enqueueStaffCancel($appointment->refresh());
                    });
                } catch (\Throwable $exception) {
                    Log::warning('WhatsApp cancellation enqueue failed', ['error' => $exception->getMessage()]);
                }
            }

            if ($newStatus === AppointmentStatus::CANCELLED) {
                $requeued = $this->waitlistRequeue->releaseAppointment($appointment);
            }

            if ($newStatus !== AppointmentStatus::SCHEDULED) {
                $appointmentId = (string) $appointment->id;
                DB::afterCommit(function () use ($appointmentId): void {
                    app(WhatsappBookingNotifier::class)->onCancelled($appointmentId);
                });
            }

            if ($doctorChanged) {
                $this->patientTreatmentService->syncSessionDentistsFromAppointmentDoctor(
                    $appointment->id,
                    (string) $appointment->doctor_id
                );
            }

            if ($newStatus === AppointmentStatus::CHECKED_IN && $previousStatus !== AppointmentStatus::CHECKED_IN) {
                $this->invoiceService->createVisitFeeInvoiceAtCheckIn($appointment, $actor);
            }

            if (in_array($newStatus, [AppointmentStatus::CANCELLED, AppointmentStatus::NO_SHOW], true)) {
                $this->invoiceService->removeVisitFeeInvoiceWhenAppointmentCancelled($appointment, $actor);
            }
        });

        $sessionStatus = match ($appointment->status) {
            AppointmentStatus::CANCELLED => TreatmentSessionStatus::CANCELLED,
            AppointmentStatus::NO_SHOW => TreatmentSessionStatus::NO_SHOW,
            AppointmentStatus::COMPLETED => TreatmentSessionStatus::COMPLETED,
            default => null,
        };

        if ($sessionStatus) {
            $this->patientTreatmentService->syncSessionsFromAppointment(
                $appointment->id,
                $sessionStatus,
                $request->user()->id
            );
        }

        $appointment->load(['patient', 'doctor', 'service:id,name_ar,name_en,category', 'treatmentSessions.treatment.template']);

        if (
            $appointment->status === AppointmentStatus::CHECKED_IN
            && $previousStatus !== AppointmentStatus::CHECKED_IN
        ) {
            try {
                event(new PatientCheckedIn($appointment));
            } catch (\Throwable $e) {
                report($e);
            }
        }

        $payload = new AppointmentResource($appointment);
        if ($newStatus === AppointmentStatus::CANCELLED) {
            // The web app asks reception whether a requeued patient still needs an appointment.
            $payload = [
                ...$payload->resolve($request),
                'requeued_waitlist_entry' => $this->requeuedEntryResource($requeued),
            ];
        }

        return $this->successResponse($payload, 'Appointment status updated successfully.');
    }

    private function requeuedEntryResource(?WaitlistEntry $entry): ?WaitlistEntryResource
    {
        if ($entry === null) {
            return null;
        }

        return new WaitlistEntryResource($entry->load(['patient', 'preferredDoctor', 'treatmentTemplate']));
    }

    private function dispatchCheckedInDoctorReassignmentBroadcasts(
        Appointment $appointment,
        string $previousDoctorId,
    ): void {
        if ($previousDoctorId === (string) $appointment->doctor_id) {
            return;
        }

        try {
            event(new PatientCheckedIn($appointment));
            event(new PatientReassigned($appointment, $previousDoctorId));
        } catch (\Throwable $e) {
            report($e);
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
