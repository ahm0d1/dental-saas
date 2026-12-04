<?php

namespace App\Services\Scheduling;

use App\Enums\AppointmentStatus;
use App\Models\Appointment;
use App\Models\AppointmentHold;
use App\Models\Patient;
use App\Services\ClinicWorkingHoursService;
use App\Support\Appointments\DoctorWorkingDayCheck;
use App\Support\SchemaColumns;
use Illuminate\Support\Carbon;
use Illuminate\Support\Facades\DB;
use Illuminate\Validation\ValidationException;

/**
 * Staff and (later) portal booking share this occupancy check.
 * The doctor advisory lock key is hashtext(doctor_id::text), the same key
 * the appointments overlap trigger takes.
 */
class AvailabilityService
{
    public function __construct(
        private readonly ClinicWorkingHoursService $clinicWorkingHours,
        private readonly DoctorWorkingDayCheck $workingDays,
    ) {}

    public function doctorWorkingDayViolation(Carbon $scheduledAt, string $doctorId): ?string
    {
        return $this->workingDays->violationMessage($scheduledAt, $doctorId);
    }

    public function doctorConflictMessage(
        string $tenantId,
        string $doctorId,
        Carbon $scheduledAt,
        int $durationMinutes,
        ?string $ignoreAppointmentId = null,
    ): ?string {
        if ($this->doctorAppointmentOverlaps($tenantId, $doctorId, $scheduledAt, $durationMinutes, $ignoreAppointmentId)) {
            return __('errors.doctor_slot_taken');
        }

        return $this->holdConflictMessage($doctorId, $scheduledAt, $durationMinutes);
    }

    /**
     * Portal bookings share one placeholder patient, so that row must not
     * count as "the patient is already booked". Staff booking never sets
     * $portalPath, and still treats every real patient as busy.
     */
    public function patientConflictMessage(
        string $tenantId,
        string $patientId,
        Carbon $scheduledAt,
        int $durationMinutes,
        ?string $ignoreAppointmentId = null,
        bool $portalPath = false,
    ): ?string {
        if ($portalPath && $this->isPortalPlaceholder($patientId)) {
            return null;
        }

        $newEnd = $scheduledAt->copy()->addMinutes($durationMinutes);

        $exists = Appointment::query()
            ->where('tenant_id', $tenantId)
            ->where('patient_id', $patientId)
            ->whereNotIn('status', [AppointmentStatus::CANCELLED, AppointmentStatus::EXPIRED, AppointmentStatus::NO_SHOW])
            ->when($ignoreAppointmentId, fn ($query) => $query->where('id', '!=', $ignoreAppointmentId))
            ->whereRaw(
                'scheduled_at < ? AND (scheduled_at + (duration_minutes * interval \'1 minute\')) > ?',
                [$newEnd, $scheduledAt]
            )
            ->tap(fn ($query) => $this->endsAfter($query, $scheduledAt))
            ->exists();

        return $exists ? __('errors.patient_slot_taken') : null;
    }

    /**
     * Re-check under the same lock the database trigger uses.
     * Call only inside an open transaction.
     *
     * @param  bool  $checkDoctorAppointments  False only for check-in reassignment,
     *                                         which is allowed to overlap another scheduled visit.
     */
    public function assertAvailableAfterLock(
        string $tenantId,
        string $doctorId,
        string $patientId,
        Carbon $scheduledAt,
        int $durationMinutes,
        ?string $ignoreAppointmentId = null,
        bool $checkDoctorAppointments = true,
        bool $portalPath = false,
    ): void {
        $this->lockDoctor($doctorId);

        $doctorMessage = $checkDoctorAppointments
            ? $this->doctorConflictMessage($tenantId, $doctorId, $scheduledAt, $durationMinutes, $ignoreAppointmentId)
            : $this->holdConflictMessage($doctorId, $scheduledAt, $durationMinutes);

        if ($doctorMessage !== null) {
            throw ValidationException::withMessages([
                'doctor_id' => [$doctorMessage],
            ]);
        }

        // Two bookings of the same patient with two different doctors take two
        // different doctor locks: the patient lock makes them wait for each other.
        // The portal placeholder is shared by every portal booking, so it is skipped.
        if (! ($portalPath && $this->isPortalPlaceholder($patientId))) {
            $this->lockPatient($patientId);
        }

        $patientMessage = $this->patientConflictMessage(
            $tenantId,
            $patientId,
            $scheduledAt,
            $durationMinutes,
            $ignoreAppointmentId,
            $portalPath,
        );

        if ($patientMessage !== null) {
            throw ValidationException::withMessages([
                'patient_id' => [$patientMessage],
            ]);
        }
    }

    /**
     * Same key as prevent_overlapping_doctor_appointments:
     * pg_advisory_xact_lock(hashtext(doctor_id::text)).
     */
    public function lockDoctor(string $doctorId): void
    {
        if (DB::transactionLevel() < 1) {
            throw new \RuntimeException('The doctor slot lock must run inside a database transaction.');
        }

        DB::select('select pg_advisory_xact_lock(hashtext(?::text))', [$doctorId]);
    }

    /**
     * Always taken after the doctor lock (and after the appointment row lock when
     * the caller holds one), so two slot changes cannot wait on each other in a cycle.
     */
    public function lockPatient(string $patientId): void
    {
        if (DB::transactionLevel() < 1) {
            throw new \RuntimeException('The patient slot lock must run inside a database transaction.');
        }

        DB::select('select pg_advisory_xact_lock(hashtext(?::text))', ['patient:'.$patientId]);
    }

    /**
     * Doctor lock first, then the appointment row. The overlap trigger takes the
     * doctor lock on every slot or status change, so a path that locked the row
     * first and the doctor second could deadlock with a booking or a reschedule.
     *
     * $doctorId is the doctor the row will have after the change. When the row
     * already has another doctor and the caller is not moving it, someone changed
     * it in between: reject rather than lock a second doctor after the row.
     */
    public function lockDoctorThenAppointment(string $appointmentId, ?string $doctorId, bool $doctorChanging = false): Appointment
    {
        if ($doctorId !== null && $doctorId !== '') {
            $this->lockDoctor($doctorId);
        }

        $locked = Appointment::query()->whereKey($appointmentId)->lockForUpdate()->firstOrFail();

        if (! $doctorChanging && (string) $locked->doctor_id !== (string) $doctorId) {
            throw ValidationException::withMessages([
                'status' => [__('errors.appointment_changed')],
            ]);
        }

        return $locked;
    }

    private function doctorAppointmentOverlaps(
        string $tenantId,
        string $doctorId,
        Carbon $scheduledAt,
        int $durationMinutes,
        ?string $ignoreAppointmentId,
    ): bool {
        $newEnd = $scheduledAt->copy()->addMinutes($durationMinutes);

        return Appointment::query()
            ->where('tenant_id', $tenantId)
            ->where('doctor_id', $doctorId)
            ->whereNotIn('status', [AppointmentStatus::CANCELLED, AppointmentStatus::EXPIRED, AppointmentStatus::NO_SHOW])
            ->when($ignoreAppointmentId, fn ($query) => $query->where('id', '!=', $ignoreAppointmentId))
            ->whereRaw(
                'scheduled_at < ? AND (scheduled_at + (duration_minutes * interval \'1 minute\')) > ?',
                [$newEnd, $scheduledAt]
            )
            ->tap(fn ($query) => $this->endsAfter($query, $scheduledAt))
            ->exists();
    }

    /**
     * Same rows as the duration check above (end_at is kept equal to scheduled_at +
     * duration by the sync_appointment_end_at trigger), written so the
     * (tenant_id, doctor_id|patient_id, end_at) indexes skip the finished history.
     * end_at is timestamptz and scheduled_at is UTC wall time, hence AT TIME ZONE.
     */
    private function endsAfter($query, Carbon $start): void
    {
        $query->whereRaw(
            "end_at > (?::timestamp AT TIME ZONE 'UTC')",
            [$start->copy()->utc()->format('Y-m-d H:i:s')]
        );
    }

    private function holdConflictMessage(string $doctorId, Carbon $scheduledAt, int $durationMinutes): ?string
    {
        if (! SchemaColumns::has('appointment_holds', 'id')) {
            return null;
        }

        $newEnd = $scheduledAt->copy()->addMinutes($durationMinutes);

        $hold = AppointmentHold::query()
            ->where('doctor_id', $doctorId)
            ->whereNull('released_at')
            ->where('expires_at', '>', DB::raw('now()'))
            ->where('starts_at', '<', $newEnd)
            ->where('ends_at', '>', $scheduledAt)
            ->orderBy('expires_at')
            ->first();

        if ($hold === null) {
            return null;
        }

        $until = $hold->expires_at
            ->copy()
            ->timezone($this->clinicWorkingHours->clinicTimezone())
            ->format('H:i');

        return __('errors.doctor_slot_held', ['time' => $until]);
    }

    private function isPortalPlaceholder(string $patientId): bool
    {
        if (! SchemaColumns::has('patients', 'is_portal_placeholder')) {
            return false;
        }

        $patient = Patient::withoutGlobalScope(Patient::PLACEHOLDER_SCOPE)->find($patientId);

        return $patient !== null && $patient->is_portal_placeholder === true;
    }
}
