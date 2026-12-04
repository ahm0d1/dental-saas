<?php

namespace App\Services\Scheduling;

use App\Enums\AppointmentStatus;
use App\Enums\AppointmentType;
use App\Models\Appointment;
use App\Models\AppointmentHold;
use App\Models\AuditEvent;
use App\Models\BookingConsent;
use App\Models\BookingManageToken;
use App\Models\ClinicBookingSetting;
use App\Models\Patient;
use App\Models\RescheduleRequest;
use App\Models\StaffNotification;
use App\Models\Tenant;
use App\Models\User;
use App\Services\ClinicWorkingHoursService;
use App\Services\Whatsapp\WhatsappBookingNotifier;
use App\Support\PersonName;
use App\Support\Phone\EgyptMobile;
use App\Support\SchemaColumns;
use App\Support\Tenancy\TenantContext;
use Illuminate\Support\Carbon;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Log;
use Illuminate\Support\Str;
use Illuminate\Validation\ValidationException;

/**
 * Staff and portal booking transitions. Confirmed stays status=scheduled.
 * Portal confirm schedules WhatsApp only after this transaction commits.
 */
class BookingLifecycleService
{
    public const GRACE_MINUTES = 5;

    public function __construct(
        private readonly AvailabilityService $availability,
        private readonly ClinicWorkingHoursService $hours,
        private readonly WorkingMinutes $workingMinutes,
        private readonly ClinicDowntime $downtime,
    ) {}

    /**
     * @return array{appointment: Appointment, manage_token: string}
     */
    public function createPending(
        string $tenantId,
        string $doctorId,
        Carbon $startUtc,
        int $durationMinutes,
        string $name,
        string $phone,
        bool $consent,
        ?string $visitType = null,
        ?AppointmentHold $consumeHold = null,
        ?string $submissionHash = null,
        ?string $portalLocale = null,
        ?string $ip = null,
        ?string $address = null,
        ?string $dateOfBirth = null,
    ): array {
        if (! $consent) {
            throw ValidationException::withMessages(['consent' => ['Consent is required.']]);
        }

        $e164 = EgyptMobile::tryNormalize($phone);
        if ($e164 === null) {
            throw ValidationException::withMessages(['phone' => ['Enter a valid Egyptian mobile number.']]);
        }

        $placeholder = $this->placeholder($tenantId);
        $expires = $this->pendingExpiry(now(), $startUtc);
        $rawToken = Str::random(43);

        $appointment = DB::transaction(function () use ($tenantId, $doctorId, $startUtc, $durationMinutes, $name, $e164, $placeholder, $expires, $rawToken, $visitType, $consumeHold, $submissionHash, $portalLocale, $ip, $address, $dateOfBirth): Appointment {
            $limits = app(PhoneDayBookingLimit::class);
            $limits->lockPhoneDay($tenantId, $e164, $startUtc);
            $this->availability->lockDoctor($doctorId);
            $limits->assertCapacity($tenantId, $e164, $name, $startUtc, null, $ip);

            if ($consumeHold !== null) {
                $this->consumeCheckoutHold($consumeHold, $doctorId, $startUtc);
            }

            $this->availability->assertAvailableAfterLock(
                tenantId: $tenantId,
                doctorId: $doctorId,
                patientId: $placeholder->id,
                scheduledAt: $startUtc,
                durationMinutes: $durationMinutes,
                portalPath: true,
            );

            $appointment = Appointment::query()->create([
                'patient_id' => $placeholder->id,
                'doctor_id' => $doctorId,
                'created_by' => null,
                'scheduled_at' => $startUtc,
                'duration_minutes' => $durationMinutes,
                'status' => AppointmentStatus::PENDING_CONFIRMATION,
                'appointment_type' => AppointmentType::tryFrom((string) $visitType),
                'visit_type_key' => AppointmentType::tryFrom((string) $visitType)?->value,
                'source' => 'portal',
                'submitted_name' => $name,
                'submitted_phone_e164' => $e164,
                'submitted_address' => $address,
                'submitted_date_of_birth' => $dateOfBirth,
                'portal_locale' => $portalLocale === 'en' ? 'en' : 'ar',
                'submission_hash' => $submissionHash,
                'pending_expires_at' => $expires,
                'reschedule_count' => 0,
            ]);

            BookingConsent::query()->create([
                'appointment_id' => $appointment->id,
                'text_version' => 'v1',
                'consented_at' => now(),
            ]);

            BookingManageToken::query()->create([
                'appointment_id' => $appointment->id,
                'token_hash' => hash('sha256', $rawToken),
                'expires_at' => $startUtc->copy()->addMinutes($durationMinutes)->addDays(14),
            ]);

            if ($consumeHold !== null) {
                $consumeHold->appointment_id = $appointment->id;
                $consumeHold->save();
            }

            $this->audit($tenantId, 'system', null, 'booking.created_public', $appointment->id, [
                'appointment_id' => $appointment->id,
            ]);

            StaffNotification::query()->create([
                'type' => 'booking.pending',
                'entity_id' => $appointment->id,
                'body' => $name,
            ]);

            return $appointment;
        });

        return ['appointment' => $appointment->refresh(), 'manage_token' => $rawToken];
    }

    public function movePending(Appointment $appointment, string $doctorId, Carbon $startUtc, int $durationMinutes): Appointment
    {
        if ($appointment->status !== AppointmentStatus::PENDING_CONFIRMATION) {
            throw ValidationException::withMessages(['status' => [__('errors.booking_already_handled')]]);
        }
        if ((int) $appointment->reschedule_count >= 3) {
            throw ValidationException::withMessages(['status' => [__('errors.reschedule_limit')]]);
        }

        return DB::transaction(function () use ($appointment, $doctorId, $startUtc, $durationMinutes): Appointment {
            // Phone-day and doctor locks before the row lock, the order every
            // booking path uses (the overlap trigger takes the doctor lock too).
            $this->guardPhoneDay($appointment, $doctorId, $startUtc);

            $locked = Appointment::query()->whereKey($appointment->id)->lockForUpdate()->firstOrFail();
            if ($locked->status !== AppointmentStatus::PENDING_CONFIRMATION) {
                throw ValidationException::withMessages(['status' => [__('errors.booking_already_handled')]]);
            }

            $this->availability->assertAvailableAfterLock(
                tenantId: (string) $locked->tenant_id,
                doctorId: $doctorId,
                patientId: (string) $locked->patient_id,
                scheduledAt: $startUtc,
                durationMinutes: $durationMinutes,
                ignoreAppointmentId: $locked->id,
                portalPath: true,
            );

            $locked->update([
                'doctor_id' => $doctorId,
                'scheduled_at' => $startUtc,
                'duration_minutes' => $durationMinutes,
                'reschedule_count' => (int) $locked->reschedule_count + 1,
            ]);
            $this->recomputePendingExpiry($locked->refresh());
            $this->audit((string) $locked->tenant_id, 'patient', null, 'booking.rescheduled_pending', $locked->id, [
                'appointment_id' => $locked->id,
            ]);

            return $locked->refresh();
        }, 3);
    }

    /**
     * @return array{token: string, expires_at: Carbon}
     */
    public function reissueManageToken(Appointment $appointment, bool $revokeExisting = true): array
    {
        $raw = rtrim(strtr(base64_encode(random_bytes(32)), '+/', '-_'), '=');
        $expires = $appointment->scheduled_at->copy()->addMinutes((int) $appointment->duration_minutes)->addDays(14);

        DB::transaction(function () use ($appointment, $raw, $expires, $revokeExisting): void {
            if ($revokeExisting) {
                BookingManageToken::query()
                    ->where('appointment_id', $appointment->id)
                    ->whereNull('revoked_at')
                    ->update(['revoked_at' => now()]);
            }

            BookingManageToken::query()->create([
                'appointment_id' => $appointment->id,
                'token_hash' => hash('sha256', $raw),
                'expires_at' => $expires,
            ]);
        });

        return ['token' => $raw, 'expires_at' => $expires];
    }

    private function consumeCheckoutHold(AppointmentHold $hold, string $doctorId, Carbon $startUtc): void
    {
        $locked = AppointmentHold::query()->whereKey($hold->id)->lockForUpdate()->first();
        if (
            $locked === null
            || $locked->released_at !== null
            || $locked->expires_at->lte(now())
            || $locked->doctor_id !== $doctorId
            || $locked->starts_at->utc()->format('Y-m-d H:i') !== $startUtc->copy()->utc()->format('Y-m-d H:i')
        ) {
            throw ValidationException::withMessages(['hold_token' => [__('errors.portal_hold_expired')]]);
        }

        $locked->released_at = now();
        $locked->save();
        $hold->released_at = $locked->released_at;
    }

    /**
     * @return Appointment|list<array{id: string, name: string}>
     */
    public function confirm(Appointment $appointment, User $actor, ?string $patientId = null, bool $createNew = false, ?string $visitType = null): Appointment|array
    {
        $type = AppointmentType::tryFrom((string) $visitType);
        if ($type === null) {
            throw ValidationException::withMessages([
                'appointment_type' => [__('errors.visit_type_required')],
            ]);
        }

        if ($appointment->status !== AppointmentStatus::PENDING_CONFIRMATION) {
            throw ValidationException::withMessages([
                'status' => [__('errors.booking_already_handled')],
            ]);
        }

        if ($appointment->pending_expires_at !== null && $appointment->pending_expires_at->lte(now())) {
            throw ValidationException::withMessages([
                'status' => [__('errors.booking_expired')],
            ]);
        }

        $candidates = $this->matchPatients((string) $appointment->tenant_id, (string) $appointment->submitted_phone_e164, (string) $appointment->submitted_name);

        if ($patientId === null && ! $createNew && count($candidates) !== 1) {
            return array_map(fn (Patient $patient): array => [
                'id' => $patient->id,
                'name' => $patient->full_name,
            ], $candidates);
        }

        return DB::transaction(function () use ($appointment, $actor, $patientId, $createNew, $candidates, $type): Appointment {
            // Confirming turns the row into a scheduled visit, and the overlap
            // trigger then takes the doctor lock: take it before the row lock.
            $locked = $this->availability->lockDoctorThenAppointment(
                (string) $appointment->id,
                $appointment->doctor_id !== null ? (string) $appointment->doctor_id : null,
            );
            if ($locked->status !== AppointmentStatus::PENDING_CONFIRMATION) {
                throw ValidationException::withMessages([
                    'status' => [__('errors.booking_already_handled')],
                ]);
            }

            $patient = $this->resolvePatient($locked, $actor, $candidates, $patientId, $createNew);
            $updated = Appointment::query()
                ->whereKey($locked->id)
                ->where('status', AppointmentStatus::PENDING_CONFIRMATION->value)
                ->update([
                    'patient_id' => $patient->id,
                    'appointment_type' => $type->value,
                    'visit_type_key' => $type->value,
                    'status' => AppointmentStatus::SCHEDULED->value,
                    'pending_expires_at' => null,
                    'confirmed_at' => now(),
                    'confirmed_by' => $actor->id,
                    'updated_at' => now(),
                ]);

            if ($updated !== 1) {
                throw ValidationException::withMessages([
                    'status' => [__('errors.booking_already_handled')],
                ]);
            }

            $this->audit((string) $locked->tenant_id, 'user', $actor->id, 'booking.confirmed', $locked->id, [
                'appointment_id' => $locked->id,
                'patient_id' => $patient->id,
            ]);

            $appointmentId = (string) $locked->id;
            DB::afterCommit(function () use ($appointmentId): void {
                app(WhatsappBookingNotifier::class)->onConfirmed($appointmentId);
            });

            return $locked->refresh();
        }, 3);
    }

    public function cancel(Appointment $appointment, ?User $actor, string $by, ?string $reason = null): Appointment
    {
        return DB::transaction(function () use ($appointment, $actor, $by, $reason): Appointment {
            $locked = Appointment::query()->whereKey($appointment->id)->lockForUpdate()->firstOrFail();
            if ($by === 'patient' && $locked->status === AppointmentStatus::CANCELLED) {
                return $locked;
            }

            if (! in_array($locked->status, [AppointmentStatus::PENDING_CONFIRMATION, AppointmentStatus::SCHEDULED], true)) {
                throw ValidationException::withMessages([
                    'status' => [__('errors.booking_already_handled')],
                ]);
            }

            if ($by === 'patient' && $locked->source === 'portal' && $locked->status === AppointmentStatus::PENDING_CONFIRMATION) {
                $until = $locked->created_at?->copy()->addMinutes(self::GRACE_MINUTES);
                if ($until === null || now()->gte($until)) {
                    throw ValidationException::withMessages([
                        'status' => [__('errors.grace_cancel_expired')],
                    ]);
                }
            }

            if ($by === 'patient' && $locked->status === AppointmentStatus::SCHEDULED && ! $this->patientMayChange($locked)) {
                throw ValidationException::withMessages([
                    'status' => [__('errors.cancel_not_allowed_contact_clinic')],
                ]);
            }

            $updated = Appointment::query()
                ->whereKey($locked->id)
                ->where('status', $locked->status->value)
                ->update([
                    'status' => AppointmentStatus::CANCELLED->value,
                    'cancelled_at' => now(),
                    'cancelled_by_type' => $by,
                    'cancel_reason' => $reason,
                    'updated_at' => now(),
                ]);

            if ($updated !== 1) {
                throw ValidationException::withMessages([
                    'status' => [__('errors.booking_already_handled')],
                ]);
            }

            $this->closeOpenRescheduleRequests($locked, 'cancelled', $actor);
            $this->audit((string) $appointment->tenant_id, $actor ? 'user' : 'patient', $actor?->id, 'booking.cancelled', $appointment->id, [
                'appointment_id' => $appointment->id,
            ]);

            $appointmentId = (string) $appointment->id;
            if ($by === 'staff') {
                // Only adds the notice to the outbox; whatsapp:dispatch-due sends it.
                try {
                    DB::transaction(function () use ($appointment): void {
                        app(WhatsappBookingNotifier::class)->enqueueStaffCancel($appointment->refresh());
                    });
                } catch (\Throwable $exception) {
                    Log::warning('WhatsApp cancellation enqueue failed', [
                        'error' => $exception->getMessage(),
                    ]);
                }
            }
            DB::afterCommit(function () use ($appointmentId): void {
                app(WhatsappBookingNotifier::class)->onCancelled($appointmentId);
            });

            return $appointment->refresh();
        });
    }

    public function expireDue(): int
    {
        $count = 0;
        // One read for the batch; each row is re-checked in its own transaction below.
        $rows = Appointment::query()
            ->withoutGlobalScope('tenant')
            ->where('status', AppointmentStatus::PENDING_CONFIRMATION->value)
            ->where('pending_expires_at', '<=', now())
            ->orderBy('pending_expires_at')
            ->limit(100)
            ->get(['id', 'tenant_id', 'doctor_id']);

        foreach ($rows as $row) {
            $expired = TenantContext::run((string) $row->tenant_id, function () use ($row): bool {
                return DB::transaction(function () use ($row): bool {
                    // Expiring is a status change: the overlap trigger takes the
                    // doctor lock after the row lock unless we hold it first.
                    if ($row->doctor_id !== null) {
                        $this->availability->lockDoctor((string) $row->doctor_id);
                    }

                    $updated = Appointment::query()
                        ->withoutGlobalScope('tenant')
                        ->whereKey($row->id)
                        ->where('status', AppointmentStatus::PENDING_CONFIRMATION->value)
                        ->where('pending_expires_at', '<=', now())
                        ->update([
                            'status' => AppointmentStatus::EXPIRED->value,
                            'updated_at' => now(),
                        ]);
                    if ($updated !== 1) {
                        return false;
                    }
                    $this->audit((string) $row->tenant_id, 'system', null, 'booking.expired', $row->id, [
                        'appointment_id' => $row->id,
                    ]);

                    return true;
                });
            });
            $count += $expired ? 1 : 0;
        }

        $this->expireRescheduleHolds();

        return $count;
    }

    public function requestReschedule(Appointment $appointment, string $doctorId, Carbon $startUtc, int $durationMinutes): RescheduleRequest
    {
        if ($appointment->status !== AppointmentStatus::SCHEDULED) {
            throw ValidationException::withMessages(['status' => [__('errors.booking_already_handled')]]);
        }
        if (! $this->patientMayChange($appointment)) {
            throw ValidationException::withMessages(['status' => [__('errors.cancel_not_allowed_contact_clinic')]]);
        }
        if ((int) $appointment->reschedule_count >= 3) {
            throw ValidationException::withMessages(['status' => [__('errors.reschedule_limit')]]);
        }
        if ($this->openRequest($appointment) !== null) {
            throw ValidationException::withMessages(['status' => [__('errors.reschedule_limit')]]);
        }

        $expires = $this->holdExpiry((string) $appointment->tenant_id, $appointment->scheduled_at, $startUtc);

        return DB::transaction(function () use ($appointment, $doctorId, $startUtc, $durationMinutes, $expires): RescheduleRequest {
            $this->guardPhoneDay($appointment, $doctorId, $startUtc);

            // Checked again on the locked row: staff may have cancelled or checked the
            // visit in, or another request may have been opened, since the checks above.
            $locked = Appointment::query()->whereKey($appointment->id)->lockForUpdate()->firstOrFail();
            if ($locked->status !== AppointmentStatus::SCHEDULED) {
                throw ValidationException::withMessages(['status' => [__('errors.booking_already_handled')]]);
            }
            if ($this->openRequest($locked) !== null) {
                throw ValidationException::withMessages(['status' => [__('errors.reschedule_limit')]]);
            }

            $this->availability->assertAvailableAfterLock(
                tenantId: (string) $appointment->tenant_id,
                doctorId: $doctorId,
                patientId: (string) $appointment->patient_id,
                scheduledAt: $startUtc,
                durationMinutes: $durationMinutes,
                ignoreAppointmentId: $appointment->id,
            );

            $hold = AppointmentHold::query()->create([
                'doctor_id' => $doctorId,
                'starts_at' => $startUtc,
                'ends_at' => $startUtc->copy()->addMinutes($durationMinutes),
                'kind' => 'reschedule_request',
                'session_token_hash' => hash('sha256', (string) Str::uuid()),
                'expires_at' => $expires,
                'appointment_id' => $appointment->id,
            ]);

            $request = RescheduleRequest::query()->create([
                'appointment_id' => $appointment->id,
                'doctor_id' => $doctorId,
                'starts_at' => $startUtc,
                'ends_at' => $startUtc->copy()->addMinutes($durationMinutes),
                'status' => 'pending',
                'hold_id' => $hold->id,
                'expires_at' => $expires,
                'requested_at' => now(),
            ]);

            $this->audit((string) $appointment->tenant_id, 'patient', null, 'reschedule.requested', $appointment->id, [
                'request_id' => $request->id,
            ]);

            StaffNotification::query()->create([
                'type' => 'booking.reschedule',
                'entity_id' => $request->id,
                'body' => (string) $appointment->submitted_name,
            ]);

            return $request;
        });
    }

    /**
     * Lock order, as in every booking path: phone-day, doctor, appointment, then the
     * appointment's reschedule requests (cancel() locks the appointment before them too).
     */
    public function approveReschedule(RescheduleRequest $request, User $actor): Appointment
    {
        if ($request->status !== 'pending') {
            throw ValidationException::withMessages(['status' => [__('errors.booking_already_handled')]]);
        }

        $outcome = DB::transaction(function () use ($request, $actor): Appointment|string {
            // A status never returns to scheduled, so an appointment that is not scheduled
            // now will not be once locked: it needs no phone-day or doctor lock.
            $current = Appointment::query()->findOrFail($request->appointment_id);
            if ($current->status === AppointmentStatus::SCHEDULED) {
                $this->guardPhoneDay($current, (string) $request->doctor_id, $request->starts_at->copy());
            }

            $appointment = Appointment::query()->whereKey($request->appointment_id)->lockForUpdate()->firstOrFail();
            $locked = RescheduleRequest::query()->whereKey($request->id)->lockForUpdate()->firstOrFail();

            if ($locked->status !== 'pending') {
                return 'errors.booking_already_handled';
            }

            // Closed here and committed: throwing would roll the closing back.
            if ($locked->expires_at->lte(now())) {
                $this->closeRequest($locked, 'expired', $actor);

                return 'errors.booking_expired';
            }

            if ($appointment->status !== AppointmentStatus::SCHEDULED) {
                $this->closeRequest($locked, 'cancelled', $actor);

                return 'errors.booking_already_handled';
            }

            $minutes = (int) abs($locked->starts_at->diffInMinutes($locked->ends_at));
            $this->releaseHold($locked);
            $this->availability->assertAvailableAfterLock(
                tenantId: (string) $appointment->tenant_id,
                doctorId: (string) $locked->doctor_id,
                patientId: (string) $appointment->patient_id,
                scheduledAt: $locked->starts_at->copy(),
                durationMinutes: $minutes,
                ignoreAppointmentId: $appointment->id,
            );

            $appointment->update([
                'doctor_id' => $locked->doctor_id,
                'scheduled_at' => $locked->starts_at,
                'duration_minutes' => $minutes,
                'reschedule_count' => (int) $appointment->reschedule_count + 1,
            ]);
            $locked->update(['status' => 'approved', 'decided_at' => now(), 'decided_by' => $actor->id]);
            $this->audit((string) $appointment->tenant_id, 'user', $actor->id, 'reschedule.approved', $appointment->id, [
                'request_id' => $locked->id,
            ]);

            $appointmentId = (string) $appointment->id;
            DB::afterCommit(function () use ($appointmentId): void {
                app(WhatsappBookingNotifier::class)->onRescheduled($appointmentId);
            });

            return $appointment->refresh();
        }, 3);

        if (is_string($outcome)) {
            throw ValidationException::withMessages(['status' => [__($outcome)]]);
        }

        return $outcome;
    }

    public function rejectReschedule(RescheduleRequest $request, User $actor): RescheduleRequest
    {
        return DB::transaction(function () use ($request, $actor): RescheduleRequest {
            $locked = RescheduleRequest::query()->whereKey($request->id)->lockForUpdate()->firstOrFail();
            if ($locked->status !== 'pending') {
                throw ValidationException::withMessages(['status' => [__('errors.booking_already_handled')]]);
            }
            $this->releaseHold($locked);
            $locked->update(['status' => 'rejected', 'decided_at' => now(), 'decided_by' => $actor->id]);
            $this->audit((string) $locked->tenant_id, 'user', $actor->id, 'reschedule.rejected', $locked->appointment_id, [
                'request_id' => $locked->id,
            ]);

            return $locked->refresh();
        });
    }

    public function recomputePendingExpiry(Appointment $appointment): void
    {
        if ($appointment->status !== AppointmentStatus::PENDING_CONFIRMATION) {
            return;
        }

        $appointment->pending_expires_at = $this->pendingExpiry(
            $appointment->created_at ?? now(),
            $appointment->scheduled_at->copy(),
        );
        $appointment->save();
    }

    public function placeholder(string $tenantId): Patient
    {
        $existing = Patient::withoutGlobalScope(Patient::PLACEHOLDER_SCOPE)
            ->where('is_portal_placeholder', true)
            ->first();
        if ($existing !== null) {
            return $existing;
        }

        $patient = new Patient;
        $patient->forceFill([
            'tenant_id' => $tenantId,
            'full_name' => 'Portal booking',
            'phone' => null,
            'is_portal_placeholder' => true,
        ]);
        $patient->save();

        return $patient;
    }

    /**
     * @param  list<Patient>  $candidates
     */
    private function resolvePatient(Appointment $appointment, User $actor, array $candidates, ?string $patientId, bool $createNew): Patient
    {
        if ($patientId !== null) {
            $chosen = Patient::query()->find($patientId);
            if ($chosen === null) {
                throw ValidationException::withMessages(['patient_id' => [__('errors.invalid')]]);
            }

            return $this->optIn($this->fillMissingFromSubmission($chosen, $appointment), $actor);
        }

        if (! $createNew && count($candidates) === 1) {
            return $this->optIn($this->fillMissingFromSubmission($candidates[0], $appointment), $actor);
        }

        $patient = Patient::query()->create([
            'full_name' => (string) $appointment->submitted_name,
            'phone' => $this->localPhone((string) $appointment->submitted_phone_e164),
            'address' => $appointment->submitted_address,
            'date_of_birth' => $appointment->submitted_date_of_birth,
        ]);

        return $this->optIn($patient, $actor);
    }

    /**
     * Copies the portal address / birth date onto an existing patient only where the
     * record has none. Saved by optIn().
     */
    private function fillMissingFromSubmission(Patient $patient, Appointment $appointment): Patient
    {
        if (blank($patient->address) && filled($appointment->submitted_address)) {
            $patient->address = $appointment->submitted_address;
        }
        if ($patient->date_of_birth === null && $appointment->submitted_date_of_birth !== null) {
            $patient->date_of_birth = $appointment->submitted_date_of_birth;
        }

        return $patient;
    }

    private function optIn(Patient $patient, User $actor): Patient
    {
        // The booking form makes consent mandatory, so it never cancels a "stop"
        // that staff recorded for this patient.
        $extra = $patient->receivesWhatsapp() ? [
            'whatsapp_opt_in' => true,
            'whatsapp_opt_in_at' => now(),
        ] : [];
        if (SchemaColumns::has('patients', 'source')) {
            $extra['source'] = 'portal';
        }
        if (SchemaColumns::has('patients', 'by_user_id')) {
            $extra['by_user_id'] = $actor->id;
        }
        $patient->forceFill($extra);
        $patient->save();

        return $patient;
    }

    /**
     * @return list<Patient>
     */
    private function matchPatients(string $tenantId, string $e164, string $name): array
    {
        $local = $this->localPhone($e164);
        $needle = $this->normalizeName($name);
        $patients = Patient::query()
            ->where('tenant_id', $tenantId)
            ->where(function ($query) use ($e164, $local): void {
                $query->where('phone_e164', $e164)->orWhere('phone', $local);
            })
            ->get();

        $named = $patients->filter(fn (Patient $patient): bool => $this->normalizeName($patient->full_name) === $needle)->values();
        if ($named->count() === 1) {
            return [$named->first()];
        }

        return $patients->all();
    }

    private function pendingExpiry(Carbon $bookedAt, Carbon $slotStart): Carbon
    {
        $expiry = $bookedAt->copy()->addHours(24);

        return $expiry->greaterThan($slotStart) ? $slotStart->copy() : $expiry;
    }

    private function holdExpiry(string $tenantId, Carbon $originalStart, Carbon $newStart): Carbon
    {
        $settings = ClinicBookingSetting::query()->first();
        $minutes = (int) ($settings->reschedule_hold_working_minutes ?? 30);
        $expiry = $this->workingMinutes->add(now(), $minutes, $this->schedule($tenantId), $this->timezone($tenantId), $this->downtime->closures($tenantId), $this->downtime->breaks($tenantId));
        $cap = $originalStart->lt($newStart) ? $originalStart->copy() : $newStart->copy();

        return $expiry->greaterThan($cap) ? $cap : $expiry;
    }

    private function patientMayChange(Appointment $appointment): bool
    {
        $settings = ClinicBookingSetting::query()->first();
        $hours = (int) ($settings->self_cancel_cutoff_hours ?? 12);
        $cutoff = $appointment->scheduled_at->copy()->subHours($hours);

        return now()->lte($cutoff);
    }

    /**
     * @return array<string, array{is_open: bool, open: string, close: string}>
     */
    private function schedule(string $tenantId): array
    {
        $tenant = Tenant::query()->findOrFail($tenantId);

        return $this->hours->resolveForTenant($tenant);
    }

    private function timezone(string $tenantId): string
    {
        $settings = ClinicBookingSetting::query()->first();

        return (string) ($settings->timezone ?? $this->hours->clinicTimezone());
    }

    private function openRequest(Appointment $appointment): ?RescheduleRequest
    {
        return RescheduleRequest::query()
            ->where('appointment_id', $appointment->id)
            ->where('status', 'pending')
            ->first();
    }

    /**
     * Closes the appointment's pending reschedule requests and frees the slots they hold.
     * Call it with the appointment row locked: requests are locked after their appointment.
     */
    public function closeOpenRescheduleRequests(Appointment $appointment, string $status, ?User $actor): void
    {
        $open = RescheduleRequest::query()
            ->where('appointment_id', $appointment->id)
            ->where('status', 'pending')
            ->lockForUpdate()
            ->get();
        foreach ($open as $request) {
            $this->closeRequest($request, $status, $actor);
        }
    }

    private function closeRequest(RescheduleRequest $request, string $status, ?User $actor): void
    {
        $this->releaseHold($request);
        $request->update([
            'status' => $status,
            'decided_at' => now(),
            'decided_by' => $actor?->id,
        ]);
    }

    private function releaseHold(RescheduleRequest $request): void
    {
        if ($request->hold_id === null) {
            return;
        }
        AppointmentHold::query()->whereKey($request->hold_id)->update(['released_at' => now()]);
    }

    private function expireRescheduleHolds(): void
    {
        $due = RescheduleRequest::query()
            ->withoutGlobalScope('tenant')
            ->where('status', 'pending')
            ->where('expires_at', '<=', now())
            ->limit(100)
            ->get();
        foreach ($due as $request) {
            TenantContext::run((string) $request->tenant_id, function () use ($request): void {
                DB::transaction(function () use ($request): void {
                    $updated = RescheduleRequest::query()
                        ->withoutGlobalScope('tenant')
                        ->whereKey($request->id)
                        ->where('status', 'pending')
                        ->update(['status' => 'expired', 'decided_at' => now()]);
                    if ($updated === 1) {
                        $this->releaseHold($request);
                    }
                });
            });
        }
    }

    /**
     * @param  array<string, mixed>  $metadata
     */
    private function audit(string $tenantId, string $actorType, ?string $actorId, string $event, string $entityId, array $metadata): void
    {
        AuditEvent::query()->create([
            'tenant_id' => $tenantId,
            'actor_type' => $actorType,
            'actor_id' => $actorId,
            'event_type' => $event,
            'entity_type' => 'appointment',
            'entity_id' => $entityId,
            'metadata' => $metadata,
            'created_at' => now(),
        ]);
    }

    private function guardPhoneDay(Appointment $appointment, string $doctorId, Carbon $startUtc): void
    {
        $e164 = $appointment->submitted_phone_e164;
        if (! is_string($e164) || $e164 === '') {
            $this->availability->lockDoctor($doctorId);

            return;
        }

        $name = (string) ($appointment->submitted_name ?: $appointment->patient?->full_name ?: '');
        $limits = app(PhoneDayBookingLimit::class);
        $limits->lockPhoneDay((string) $appointment->tenant_id, $e164, $startUtc);
        $this->availability->lockDoctor($doctorId);
        $limits->assertCapacity((string) $appointment->tenant_id, $e164, $name, $startUtc, $appointment->id, request()->ip());
    }

    private function normalizeName(string $name): string
    {
        return PersonName::normalize($name);
    }

    private function localPhone(string $e164): string
    {
        return str_starts_with($e164, '+20') ? '0'.substr($e164, 3) : $e164;
    }
}
