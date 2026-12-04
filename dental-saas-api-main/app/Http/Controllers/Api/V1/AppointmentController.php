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

        // A malformed id or date reached Postgres and came back as a 500.
        $request->validate([
            'patient_id' => ['nullable', 'uuid'],
            'doctor_id' => ['nullable', 'uuid'],
            'status' => ['nullable', Rule::enum(AppointmentStatus::class)],
            'date_from' => ['nullable', 'date'],
            'date_to' => ['nullable', 'date'],
            'checked_in_from' => ['nullable', 'date'],
            'checked_in_to' => ['nullable', 'date'],
            'started_from' => ['nullable', 'date'],
            'started_to' => ['nullable', 'date'],
            'sort' => ['nullable', 'string', Rule::in(['scheduled_at', '-scheduled_at', 'checked_in_at', '-checked_in_at'])],
            ...$this->paginationRules(),
        ]);

        $query = Appointment::query()->with([
            'patient',
            'doctor',
            'service:id,name_ar,name_en,category',
            'treatmentSessions.treatment.template',
            // total_price sums the teeth: load them here, not once per treatment.
            'treatmentSessions.treatment.teeth',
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
        $request->validate($this->paginationRules());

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
        $data = $this->appointmentService->applyServiceDefaults($validated);
        $submittedTreatmentIds = array_key_exists('patient_treatment_ids', $data)
            ? $data['patient_treatment_ids']
            : null;
        unset($data['patient_treatment_ids']);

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

        $doctorChanging = array_key_exists('doctor_id', $data)
            && (string) $data['doctor_id'] !== (string) $appointment->doctor_id;
        $targetDoctorId = $doctorChanging
            ? (string) $data['doctor_id']
            : ($appointment->doctor_id !== null ? (string) $appointment->doctor_id : null);

        /** @var User $actor */
        $actor = $request->user();

        // One transaction for the row, the slot re-check and the treatment links:
        // a failed link no longer leaves half of the edit saved.
        [$appointment, $previousStart] = DB::transaction(
            function () use ($appointment, $data, $submittedTreatmentIds, $slotChanged, $doctorChanging, $targetDoctorId, $actor): array {
                $locked = $slotChanged
                    ? $this->availability->lockDoctorThenAppointment((string) $appointment->id, $targetDoctorId, $doctorChanging)
                    : Appointment::query()->whereKey($appointment->id)->lockForUpdate()->firstOrFail();

                $this->authorize('update', $locked);
                $this->assertEditableInStatus($locked, $data, $submittedTreatmentIds);
                $previousStart = $locked->scheduled_at->copy();

                if (array_key_exists('patient_id', $data)
                    && (string) $data['patient_id'] !== (string) $locked->patient_id
                    && ($locked->treatmentSessions()->exists() || $locked->invoices()->exists())) {
                    throw ValidationException::withMessages([
                        'patient_id' => 'Cannot change the patient of an appointment that has sessions or invoices.',
                    ]);
                }

                if ($slotChanged && $targetDoctorId !== null) {
                    $this->availability->assertAvailableAfterLock(
                        tenantId: (string) $actor->tenant_id,
                        doctorId: $targetDoctorId,
                        patientId: (string) ($data['patient_id'] ?? $locked->patient_id),
                        scheduledAt: array_key_exists('scheduled_at', $data)
                            ? Carbon::parse($data['scheduled_at'])
                            : $locked->scheduled_at->copy(),
                        durationMinutes: array_key_exists('duration_minutes', $data)
                            ? (int) $data['duration_minutes']
                            : (int) $locked->duration_minutes,
                        ignoreAppointmentId: $locked->id,
                    );
                }

                $locked->update($data);

                // Staff moved the visit: a patient's pending request to move it is stale.
                if ($locked->wasChanged(['scheduled_at', 'doctor_id', 'duration_minutes'])) {
                    $this->bookings->closeOpenRescheduleRequests($locked, 'cancelled', $actor);
                }

                if (is_array($submittedTreatmentIds)) {
                    $treatmentIds = $this->treatmentIdsForType(
                        ['appointment_type' => $data['appointment_type'] ?? $locked->appointment_type],
                        $submittedTreatmentIds
                    );
                    $this->patientTreatmentService->attachTreatmentsToAppointment(
                        $locked->id,
                        $treatmentIds,
                        (string) $locked->doctor_id,
                        $locked->scheduled_at->toDateTimeString(),
                        (string) $actor->id
                    );
                }

                if ($slotChanged && $locked->status === AppointmentStatus::PENDING_CONFIRMATION) {
                    $this->bookings->recomputePendingExpiry($locked->refresh());
                }

                return [$locked->refresh(), $previousStart];
            },
            3,
        );

        if (
            array_key_exists('scheduled_at', $data)
            && ! $appointment->scheduled_at->equalTo($previousStart)
        ) {
            app(WhatsappBookingNotifier::class)->onRescheduled((string) $appointment->id);
        }

        $appointment->load(['patient', 'doctor', 'service:id,name_ar,name_en,category', 'treatmentSessions.treatment.template', 'treatmentSessions.treatment.teeth']);

        return $this->successResponse(
            new AppointmentResource($appointment),
            'Appointment updated successfully.'
        );
    }

    public function destroy(Appointment $appointment)
    {
        $this->authorize('delete', $appointment);

        /** @var User $actor */
        $actor = request()->user();
        $appointmentId = (string) $appointment->id;
        $requeued = DB::transaction(function () use ($appointment, $actor): ?WaitlistEntry {
            $locked = Appointment::query()->whereKey($appointment->id)->lockForUpdate()->firstOrFail();
            $this->authorize('delete', $locked);

            // An invoice (even a deleted one), a session or a clinical record means
            // the visit happened or was billed: deleting would orphan that history.
            // Such an appointment is cancelled instead.
            if ($this->appointmentHasRecords((string) $locked->id)) {
                throw ValidationException::withMessages([
                    'appointment' => [__('errors.appointment_has_records')],
                ]);
            }

            $requeued = $this->waitlistRequeue->releaseAppointment($locked);
            // The requests go with the row (cascade), but their holds would keep the slots.
            $this->bookings->closeOpenRescheduleRequests($locked, 'cancelled', $actor);
            $locked->delete();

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

        /** @var User $actor */
        $actor = $request->user();

        $requestedDoctorId = isset($data['doctor_id']) ? (string) $data['doctor_id'] : null;
        $doctorChanging = $requestedDoctorId !== null && $requestedDoctorId !== (string) $appointment->doctor_id;
        $targetDoctorId = $doctorChanging
            ? $requestedDoctorId
            : ($appointment->doctor_id !== null ? (string) $appointment->doctor_id : null);

        // The route model may be stale: another request can check in, cancel or
        // reassign the same appointment at the same moment. Every rule below is
        // checked again on the locked row.
        $outcome = DB::transaction(
            function () use ($appointment, $newStatus, $requestedDoctorId, $targetDoctorId, $doctorChanging, $actor): array {
                $locked = $this->availability->lockDoctorThenAppointment(
                    (string) $appointment->id,
                    $targetDoctorId,
                    $doctorChanging,
                );

                if ($locked->status === AppointmentStatus::PENDING_CONFIRMATION) {
                    throw ValidationException::withMessages([
                        'status' => [__('errors.booking_use_requests')],
                    ]);
                }

                return $locked->status === $newStatus
                    ? $this->reassignWithinStatus($locked, $newStatus, $requestedDoctorId)
                    : $this->changeStatus($locked, $newStatus, $requestedDoctorId, $actor);
            },
            3,
        );

        if (isset($outcome['error'])) {
            return $this->errorResponse($outcome['error'], 422, ['status' => [$outcome['error']]]);
        }

        /** @var Appointment $appointment */
        $appointment = $outcome['appointment'];
        $appointment->load(['patient', 'doctor', 'service:id,name_ar,name_en,category', 'treatmentSessions.treatment.template', 'treatmentSessions.treatment.teeth']);

        if ($outcome['kind'] === 'reassigned' && $appointment->status === AppointmentStatus::CHECKED_IN) {
            $this->dispatchCheckedInDoctorReassignmentBroadcasts($appointment, $outcome['previous_doctor_id']);
        }

        if ($outcome['kind'] === 'status' && $outcome['checked_in']) {
            try {
                event(new PatientCheckedIn($appointment));
            } catch (\Throwable $e) {
                report($e);
            }
        }

        $payload = new AppointmentResource($appointment);
        if ($outcome['kind'] === 'status' && $newStatus === AppointmentStatus::CANCELLED) {
            // The web app asks reception whether a requeued patient still needs an appointment.
            $payload = [
                ...$payload->resolve($request),
                'requeued_waitlist_entry' => $this->requeuedEntryResource($outcome['requeued']),
            ];
        }

        return $this->successResponse($payload, 'Appointment status updated successfully.');
    }

    /**
     * Same status again: only a doctor reassignment (checked-in patient moved
     * to another doctor) changes anything. Runs on the locked row.
     *
     * @return array{kind: string, appointment: Appointment, previous_doctor_id?: string}
     */
    private function reassignWithinStatus(Appointment $locked, AppointmentStatus $status, ?string $requestedDoctorId): array
    {
        if ($requestedDoctorId === null || $requestedDoctorId === (string) $locked->doctor_id) {
            $this->authorize('view', $locked);

            return ['kind' => 'unchanged', 'appointment' => $locked];
        }

        $this->authorize('updateStatusRole', [$locked, $status]);

        $previousDoctorId = (string) $locked->doctor_id;
        if ($locked->booked_doctor_id === null && $locked->doctor_id !== null) {
            $locked->booked_doctor_id = $locked->doctor_id;
        }
        $locked->doctor_id = $requestedDoctorId;

        // A checked-in patient may join a doctor who still has a scheduled visit
        // at that time, the same rule as the first check-in with a doctor change.
        $this->availability->assertAvailableAfterLock(
            tenantId: (string) $locked->tenant_id,
            doctorId: $requestedDoctorId,
            patientId: (string) $locked->patient_id,
            scheduledAt: $locked->scheduled_at->copy(),
            durationMinutes: (int) $locked->duration_minutes,
            ignoreAppointmentId: $locked->id,
            checkDoctorAppointments: $status !== AppointmentStatus::CHECKED_IN,
        );
        $locked->save();

        $this->patientTreatmentService->syncSessionDentistsFromAppointmentDoctor(
            $locked->id,
            $requestedDoctorId
        );

        return ['kind' => 'reassigned', 'appointment' => $locked, 'previous_doctor_id' => $previousDoctorId];
    }

    /**
     * A real status change, with its invoice, waitlist and session side effects
     * in the same transaction. Runs on the locked row.
     *
     * @return array{kind: string, appointment?: Appointment, checked_in?: bool, requeued?: ?WaitlistEntry, error?: string}
     */
    private function changeStatus(Appointment $locked, AppointmentStatus $newStatus, ?string $requestedDoctorId, User $actor): array
    {
        $this->authorize('updateStatusRole', [$locked, $newStatus]);

        if (! $locked->status->canTransitionTo($newStatus)) {
            return [
                'kind' => 'error',
                'error' => __('errors.appointment_invalid_status_transition', [
                    'from' => $locked->status->value,
                    'to' => $newStatus->value,
                ]),
            ];
        }

        $previousStatus = $locked->status;
        $transitionAt = now();

        $locked->status = $newStatus;

        if ($newStatus === AppointmentStatus::CHECKED_IN) {
            $locked->checked_in_at = $transitionAt;
        } elseif ($newStatus === AppointmentStatus::IN_PROGRESS) {
            $locked->started_at = $transitionAt;
        } elseif ($newStatus === AppointmentStatus::COMPLETED) {
            $locked->completed_at = $transitionAt;
        } elseif ($newStatus === AppointmentStatus::CANCELLED) {
            $locked->cancelled_at = $locked->cancelled_at ?? $transitionAt;
            $locked->cancelled_by_type = $locked->cancelled_by_type ?? 'staff';
        }

        $doctorChanged = false;
        if ($requestedDoctorId !== null && $requestedDoctorId !== (string) $locked->doctor_id) {
            if ($locked->booked_doctor_id === null && $locked->doctor_id !== null) {
                $locked->booked_doctor_id = $locked->doctor_id;
            }
            $locked->doctor_id = $requestedDoctorId;
            $doctorChanged = true;
        }

        if ($doctorChanged) {
            $checkInReassignment = $newStatus === AppointmentStatus::CHECKED_IN
                && in_array($previousStatus, [AppointmentStatus::SCHEDULED, AppointmentStatus::CHECKED_IN], true);

            $this->availability->assertAvailableAfterLock(
                tenantId: (string) $locked->tenant_id,
                doctorId: (string) $locked->doctor_id,
                patientId: (string) $locked->patient_id,
                scheduledAt: $locked->scheduled_at->copy(),
                durationMinutes: (int) $locked->duration_minutes,
                ignoreAppointmentId: $locked->id,
                checkDoctorAppointments: ! $checkInReassignment,
            );
        }

        $locked->save();

        // Only a scheduled visit can be moved: check-in, cancel and no-show close any pending request.
        $this->bookings->closeOpenRescheduleRequests($locked, 'cancelled', $actor);

        if ($newStatus === AppointmentStatus::CANCELLED && $locked->source === 'portal') {
            try {
                DB::transaction(function () use ($locked): void {
                    app(WhatsappBookingNotifier::class)->enqueueStaffCancel($locked->refresh());
                });
            } catch (\Throwable $exception) {
                Log::warning('WhatsApp cancellation enqueue failed', ['error' => $exception->getMessage()]);
            }
        }

        $requeued = null;
        if ($newStatus === AppointmentStatus::CANCELLED) {
            $requeued = $this->waitlistRequeue->releaseAppointment($locked);
        }

        if ($newStatus !== AppointmentStatus::SCHEDULED) {
            $appointmentId = (string) $locked->id;
            DB::afterCommit(function () use ($appointmentId): void {
                app(WhatsappBookingNotifier::class)->onCancelled($appointmentId);
            });
        }

        if ($doctorChanged) {
            $this->patientTreatmentService->syncSessionDentistsFromAppointmentDoctor(
                $locked->id,
                (string) $locked->doctor_id
            );
        }

        if ($newStatus === AppointmentStatus::CHECKED_IN && $previousStatus !== AppointmentStatus::CHECKED_IN) {
            $this->invoiceService->createVisitFeeInvoiceAtCheckIn($locked, $actor);
        }

        if (in_array($newStatus, [AppointmentStatus::CANCELLED, AppointmentStatus::NO_SHOW], true)) {
            $this->invoiceService->removeVisitFeeInvoiceWhenAppointmentCancelled($locked, $actor);
        }

        // Sessions follow the appointment in the same transaction, so a failure
        // here cannot leave a completed appointment with scheduled sessions.
        $sessionStatus = match ($newStatus) {
            AppointmentStatus::CANCELLED => TreatmentSessionStatus::CANCELLED,
            AppointmentStatus::NO_SHOW => TreatmentSessionStatus::NO_SHOW,
            AppointmentStatus::COMPLETED => TreatmentSessionStatus::COMPLETED,
            default => null,
        };

        if ($sessionStatus) {
            $this->patientTreatmentService->syncSessionsFromAppointment(
                $locked->id,
                $sessionStatus,
                (string) $actor->id
            );
        }

        return [
            'kind' => 'status',
            'appointment' => $locked,
            'checked_in' => $newStatus === AppointmentStatus::CHECKED_IN && $previousStatus !== AppointmentStatus::CHECKED_IN,
            'requeued' => $requeued,
        ];
    }

    /**
     * Cancelled, no-show and expired appointments are closed: a new visit is a
     * new booking. While the visit is in progress only the notes can change.
     * The edit form sends every field, so a field counts only when its value changes.
     *
     * @param  array<string, mixed>  $data
     * @param  array<int, string>|null  $treatmentIds
     */
    private function assertEditableInStatus(Appointment $locked, array $data, ?array $treatmentIds): void
    {
        if (in_array($locked->status, [AppointmentStatus::CANCELLED, AppointmentStatus::NO_SHOW, AppointmentStatus::EXPIRED], true)) {
            throw ValidationException::withMessages([
                'status' => [__('errors.appointment_closed_for_edit')],
            ]);
        }

        if ($locked->status !== AppointmentStatus::IN_PROGRESS) {
            return;
        }

        $changed = array_filter(
            array_keys($data),
            fn (string $field): bool => $field !== 'notes' && $this->fieldChanges($locked, $field, $data[$field]),
        );

        if ($changed !== [] || ($treatmentIds !== null && $treatmentIds !== [])) {
            throw ValidationException::withMessages([
                'status' => [__('errors.appointment_in_progress_notes_only')],
            ]);
        }
    }

    private function fieldChanges(Appointment $appointment, string $field, mixed $value): bool
    {
        $current = $appointment->getAttribute($field);

        if ($field === 'scheduled_at') {
            return $value === null || ! Carbon::parse((string) $value)->equalTo($appointment->scheduled_at);
        }

        if ($field === 'fee') {
            if ($value === null || $current === null) {
                return $value !== $current;
            }

            return bccomp(bcadd((string) $value, '0', 2), bcadd((string) $current, '0', 2), 2) !== 0;
        }

        if ($current instanceof \BackedEnum) {
            $current = $current->value;
        }
        if ($value instanceof \BackedEnum) {
            $value = $value->value;
        }

        return (string) ($value ?? '') !== (string) ($current ?? '');
    }

    private function appointmentHasRecords(string $appointmentId): bool
    {
        // Query builder on purpose: soft-deleted invoices and items count too.
        foreach (['invoices', 'invoice_items', 'treatment_sessions', 'tooth_records', 'xray_attachments', 'prescriptions'] as $table) {
            if (DB::table($table)->where('appointment_id', $appointmentId)->exists()) {
                return true;
            }
        }

        return false;
    }

    /**
     * per_page above 100 is still capped, not rejected, as before.
     *
     * @return array<string, list<string>>
     */
    private function paginationRules(): array
    {
        return [
            'per_page' => ['nullable', 'integer', 'min:1'],
            'page' => ['nullable', 'integer', 'min:1'],
        ];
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
