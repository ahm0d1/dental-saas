<?php

namespace App\Services\Scheduling;

use App\Enums\AppointmentStatus;
use App\Enums\ClinicModule;
use App\Enums\TenantStatus;
use App\Enums\UserRole;
use App\Exceptions\DailyLimitReached;
use App\Models\AbuseEvent;
use App\Models\Appointment;
use App\Models\AppointmentHold;
use App\Models\BookingConsent;
use App\Models\BookingManageToken;
use App\Models\ClinicBookingSetting;
use App\Models\ClinicBookingSlug;
use App\Models\Patient;
use App\Models\Tenant;
use App\Models\User;
use App\Services\ClinicWorkingHoursService;
use App\Support\Phone\EgyptMobile;
use App\Support\SchemaColumns;
use App\Support\Tenancy\CurrentTenant;
use App\Support\Tenancy\TenantContext;
use Illuminate\Support\Carbon;
use Illuminate\Support\Collection;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\RateLimiter;
use Illuminate\Validation\ValidationException;

class PublicBookingService
{
    public function __construct(
        private readonly BookingLifecycleService $bookings,
        private readonly AvailabilityService $availability,
        private readonly ClinicWorkingHoursService $hours,
        private readonly TurnstileVerifier $turnstile,
    ) {}

    /**
     * @return array{setting: ClinicBookingSetting, tenant: Tenant}|array{redirect: string}|array{missing: true}
     */
    public function resolve(string $slug): array
    {
        $slug = strtolower($slug);
        $setting = ClinicBookingSetting::query()
            ->withoutGlobalScope('tenant')
            ->whereRaw('lower(slug) = ?', [$slug])
            ->first();

        if ($setting !== null && $setting->online_booking_enabled) {
            $tenant = Tenant::query()->find($setting->tenant_id);
            if (
                $tenant !== null
                && $tenant->status === TenantStatus::ACTIVE
                && $tenant->moduleEnabled(ClinicModule::ONLINE_BOOKING)
            ) {
                return ['setting' => $setting, 'tenant' => $tenant];
            }
        }

        $history = ClinicBookingSlug::query()
            ->withoutGlobalScope('tenant')
            ->whereRaw('lower(slug) = ?', [$slug])
            ->first();
        if ($history !== null) {
            $current = ClinicBookingSetting::query()
                ->withoutGlobalScope('tenant')
                ->where('tenant_id', $history->tenant_id)
                ->first();
            if (
                $current !== null
                && is_string($current->slug)
                && $current->slug !== ''
                && $current->online_booking_enabled
            ) {
                return ['redirect' => $current->slug];
            }
        }

        return ['missing' => true];
    }

    /**
     * @return array<string, mixed>
     */
    public function profile(ClinicBookingSetting $setting): array
    {
        return [
            'name' => $setting->public_name ?: 'Clinic',
            'phone' => $setting->contact_phone,
            'timezone' => $setting->timezone ?: $this->hours->clinicTimezone(),
            'slot_minutes' => $this->slotMinutes($setting),
            'max_horizon_days' => (int) $setting->max_horizon_days,
            'doctors' => $this->bookableDoctors()->map(fn (User $doctor): array => [
                'public_id' => $doctor->public_id,
                'name' => $doctor->name,
            ])->values()->all(),
            'turnstile_site_key' => $this->turnstile->siteKey(),
        ];
    }

    /**
     * @return list<array{doctor_public_id: string, doctor_name: string, start_at: string}>
     */
    public function slots(ClinicBookingSetting $setting, Carbon $from, Carbon $to, ?int $durationMinutes = null): array
    {
        return $this->calendarStarts($setting, $from, $to, $durationMinutes)['open'];
    }

    /**
     * @return array{open: list<array{doctor_public_id: string, doctor_name: string, start_at: string}>}
     */
    public function calendarStarts(ClinicBookingSetting $setting, Carbon $from, Carbon $to, ?int $durationMinutes = null): array
    {
        $span = $from->copy()->startOfDay()->diffInDays($to->copy()->startOfDay());
        if ($span < 0 || $span > 31) {
            throw ValidationException::withMessages(['to' => ['Choose a range of 31 days or less.']]);
        }

        $timezone = $setting->timezone ?: $this->hours->clinicTimezone();
        $horizonEnd = now($timezone)->startOfDay()->addDays((int) $setting->max_horizon_days)->endOfDay();
        $notice = now()->addMinutes((int) $setting->min_notice_minutes);
        $doctors = $this->bookableDoctors();
        $schedule = $this->hours->resolveForTenant(Tenant::query()->findOrFail($setting->tenant_id));
        $closures = $this->closures((string) $setting->tenant_id);
        $breaks = $this->breaks((string) $setting->tenant_id);
        $rangeStart = $from->copy()->timezone($timezone)->startOfDay()->utc();
        $rangeEnd = $to->copy()->timezone($timezone)->endOfDay()->utc();
        $busy = $this->busyBlocks($doctors->pluck('id')->all(), $rangeStart, $rangeEnd);
        $busyAt = [];
        foreach ($busy as $doctorId => $blocks) {
            foreach ($blocks as $block) {
                $busyAt[$doctorId][] = [$block['start']->getTimestamp(), $block['end']->getTimestamp()];
            }
        }
        $nowTs = now()->getTimestamp();
        $noticeTs = $notice->getTimestamp();
        $duration = $durationMinutes ?? $this->slotMinutes($setting);

        $slots = [];
        foreach ($doctors as $doctor) {
            $cursor = $from->copy()->timezone($timezone)->startOfDay();
            $last = $to->copy()->timezone($timezone)->startOfDay();
            $doctorBusy = $busyAt[$doctor->id] ?? [];
            while ($cursor->lte($last)) {
                $day = strtolower($cursor->englishDayOfWeek);
                $hours = $schedule[$day] ?? null;
                $date = $cursor->toDateString();
                $closed = $hours === null || ! $hours['is_open'] || $this->dateClosed($date, $closures);
                $works = $doctor->working_days === null || in_array($day, $doctor->working_days, true);
                if (! $closed && $works) {
                    $open = $this->at($cursor, $hours['open']);
                    $closeTs = $this->at($cursor, $hours['close'])->getTimestamp();
                    for ($start = $open->copy(); $start->getTimestamp() + ($duration * 60) <= $closeTs; $start->addMinutes(15)) {
                        $startUtc = $start->copy()->utc();
                        $startTs = $startUtc->getTimestamp();
                        if ($startTs < $nowTs || $startTs < $noticeTs || $start->gt($horizonEnd)) {
                            continue;
                        }
                        if ($breaks !== [] && $this->hitsBreak($day, $start, $duration, $breaks)) {
                            continue;
                        }
                        if ($this->overlapsAt($doctorBusy, $startTs, $duration)) {
                            continue;
                        }
                        $slots[] = [
                            'doctor_public_id' => $doctor->public_id,
                            'doctor_name' => $doctor->name,
                            'start_at' => $startUtc->toIso8601String(),
                        ];
                    }
                }
                $cursor->addDay();
            }
        }

        usort($slots, function (array $a, array $b): int {
            return [$a['start_at'], $a['doctor_name']] <=> [$b['start_at'], $b['doctor_name']];
        });

        return ['open' => $slots];
    }

    /**
     * Occupied times for the public calendar. No patient names or phones.
     *
     * @return list<array{doctor_public_id: string, doctor_name: string, start_at: string, duration_minutes: int}>
     */
    public function booked(ClinicBookingSetting $setting, Carbon $from, Carbon $to): array
    {
        $span = $from->copy()->startOfDay()->diffInDays($to->copy()->startOfDay());
        if ($span < 0 || $span > 31) {
            return [];
        }

        $timezone = $setting->timezone ?: $this->hours->clinicTimezone();
        $rangeStart = $from->copy()->timezone($timezone)->startOfDay()->utc();
        $rangeEnd = $to->copy()->timezone($timezone)->endOfDay()->utc();
        $doctors = $this->bookableDoctors()->keyBy('id');
        if ($doctors->isEmpty()) {
            return [];
        }

        $rows = [];
        $appointments = Appointment::query()
            ->whereIn('doctor_id', $doctors->keys()->all())
            ->whereNotIn('status', [AppointmentStatus::CANCELLED, AppointmentStatus::EXPIRED, AppointmentStatus::NO_SHOW])
            ->where('scheduled_at', '>=', now())
            ->where('scheduled_at', '<', $rangeEnd)
            ->whereRaw("(scheduled_at + (duration_minutes * interval '1 minute')) > ?", [$rangeStart])
            ->get(['doctor_id', 'scheduled_at', 'duration_minutes']);

        foreach ($appointments as $appointment) {
            $doctor = $doctors->get($appointment->doctor_id);
            if ($doctor === null) {
                continue;
            }
            $rows[] = [
                'doctor_public_id' => $doctor->public_id,
                'doctor_name' => $doctor->name,
                'start_at' => $appointment->scheduled_at->copy()->utc()->toIso8601String(),
                'duration_minutes' => (int) $appointment->duration_minutes,
            ];
        }

        $holds = AppointmentHold::query()
            ->whereIn('doctor_id', $doctors->keys()->all())
            ->whereNull('released_at')
            ->where('expires_at', '>', now())
            ->where('starts_at', '>=', now())
            ->where('starts_at', '<', $rangeEnd)
            ->where('ends_at', '>', $rangeStart)
            ->get(['doctor_id', 'starts_at', 'ends_at']);

        foreach ($holds as $hold) {
            $doctor = $doctors->get($hold->doctor_id);
            if ($doctor === null) {
                continue;
            }
            $rows[] = [
                'doctor_public_id' => $doctor->public_id,
                'doctor_name' => $doctor->name,
                'start_at' => $hold->starts_at->copy()->utc()->toIso8601String(),
                'duration_minutes' => max(1, (int) abs($hold->starts_at->diffInMinutes($hold->ends_at))),
            ];
        }

        return $rows;
    }

    /**
     * @return array{token: string, expires_at: string, summary: array{duration_minutes: int, doctor_public_id: string, doctor_name: string, start_at: string, timezone: string}}
     */
    public function hold(ClinicBookingSetting $setting, string $sessionHash, string $doctorPublicId, Carbon $startUtc, string $ip, ?string $turnstileToken): array
    {
        $this->turnstile->assertValid($turnstileToken, $ip);
        $doctor = $this->doctor($doctorPublicId);
        $duration = $this->slotMinutes($setting);
        $this->assertBookableSlot($setting, $doctor, $startUtc, $duration);

        $raw = bin2hex(random_bytes(16));
        $holdMinutes = max(1, (int) $setting->temp_hold_minutes);

        $hold = DB::transaction(function () use ($setting, $sessionHash, $doctor, $startUtc, $raw, $duration, $holdMinutes): AppointmentHold {
            AppointmentHold::query()
                ->where('portal_session_hash', $sessionHash)
                ->where('kind', 'portal_checkout')
                ->whereNull('released_at')
                ->update(['released_at' => now()]);

            try {
                $this->availability->assertAvailableAfterLock(
                    tenantId: (string) $setting->tenant_id,
                    doctorId: $doctor->id,
                    patientId: $this->bookings->placeholder((string) $setting->tenant_id)->id,
                    scheduledAt: $startUtc,
                    durationMinutes: $duration,
                    portalPath: true,
                );
            } catch (ValidationException) {
                throw ValidationException::withMessages(['start_at' => [__('errors.portal_slot_taken')]]);
            }

            return AppointmentHold::query()->create([
                'doctor_id' => $doctor->id,
                'starts_at' => $startUtc,
                'ends_at' => $startUtc->copy()->addMinutes($duration),
                'kind' => 'portal_checkout',
                'session_token_hash' => hash('sha256', $raw),
                'portal_session_hash' => $sessionHash,
                'expires_at' => now()->addMinutes($holdMinutes),
            ]);
        });

        return [
            'token' => $raw,
            'expires_at' => $hold->expires_at->copy()->utc()->toIso8601String(),
            'summary' => [
                'duration_minutes' => $duration,
                'doctor_public_id' => $doctor->public_id,
                'doctor_name' => $doctor->name,
                'start_at' => $startUtc->copy()->utc()->toIso8601String(),
                'timezone' => $setting->timezone ?: $this->hours->clinicTimezone(),
            ],
        ];
    }

    public function release(string $token, string $sessionHash): void
    {
        $hold = $this->findHold($token, $sessionHash);
        if ($hold !== null && $hold->released_at === null && $hold->appointment_id === null) {
            $hold->update(['released_at' => now()]);
        }
    }

    /**
     * @param  array{name: string, phone: string, consent: bool, honeypot: string, turnstile_token: ?string, locale?: ?string, address?: ?string, age_years?: ?int}  $input
     * @return array{appointment_id: string, manage_token: string, pending_expires_at: ?string, summary: array<string, mixed>}
     */
    public function submit(
        ClinicBookingSetting $setting,
        string $sessionHash,
        string $holdToken,
        array $input,
        string $ip,
        ?string $userAgent,
    ): array {
        $hold = $this->findHold($holdToken, $sessionHash);
        $replay = $this->replay($setting, $hold, $input);
        if ($replay !== null) {
            return $replay;
        }

        if ($hold !== null && $hold->appointment_id === null && $hold->created_at !== null && $hold->created_at->gt(now()->subSeconds(3))) {
            throw ValidationException::withMessages(['hold_token' => [__('errors.portal_hold_settling')]]);
        }

        if ($input['honeypot'] !== '') {
            $this->abuse((string) $setting->tenant_id, $ip, null, 'honeypot');
            throw ValidationException::withMessages(['patient_name' => [__('errors.portal_contact_clinic')]]);
        }
        if ($input['consent'] !== true) {
            throw ValidationException::withMessages(['consent' => ['Consent is required.']]);
        }

        // Turnstile was checked when the hold was created, and its token is single-use.
        // A live hold bound to this portal session is the proof here.
        if ($hold === null) {
            throw ValidationException::withMessages(['hold_token' => [__('errors.portal_hold_expired')]]);
        }
        if ($hold->appointment_id === null && ($hold->released_at !== null || $hold->expires_at->lte(now()))) {
            throw ValidationException::withMessages(['hold_token' => [__('errors.portal_hold_expired')]]);
        }

        $name = $this->cleanName($input['name']);
        $address = $this->cleanAddress((string) ($input['address'] ?? ''));
        $dateOfBirth = isset($input['age_years'])
            ? now($setting->timezone ?: $this->hours->clinicTimezone())->subYears((int) $input['age_years'])->toDateString()
            : null;
        $e164 = EgyptMobile::tryNormalize($input['phone']);
        if ($e164 === null) {
            throw ValidationException::withMessages(['phone' => [__('errors.portal_phone_invalid')]]);
        }

        if (! config('services.booking.disable_portal_rate_limits')) {
            $attempts = max(1, (int) config('services.booking.phone_attempts_per_day', 5));
            $phoneKey = 'portal-phone|'.$setting->tenant_id.'|'.hash('sha256', $e164);
            if (RateLimiter::tooManyAttempts($phoneKey, $attempts)) {
                $this->abuse((string) $setting->tenant_id, $ip, $e164, 'phone_rate');
                throw ValidationException::withMessages(['phone' => [__('errors.portal_contact_clinic')]]);
            }
            RateLimiter::hit($phoneKey, 86400);
        }

        $doctor = User::query()->findOrFail($hold->doctor_id);
        $heldMinutes = (int) abs($hold->starts_at->diffInMinutes($hold->ends_at));
        if ($heldMinutes !== $this->slotMinutes($setting)) {
            throw ValidationException::withMessages(['hold_token' => [__('errors.portal_slot_taken')]]);
        }
        $hash = $this->submissionHash($doctor->id, $hold->starts_at, $e164, $name);

        if ($hold->appointment_id !== null) {
            $existing = Appointment::query()->find($hold->appointment_id);
            if ($existing !== null && hash_equals((string) $existing->submission_hash, $hash)) {
                $token = $this->bookings->reissueManageToken($existing, false);

                return $this->submissionPayload($existing, $token['token'], $setting);
            }
            throw ValidationException::withMessages(['hold_token' => [__('errors.portal_contact_clinic')]]);
        }

        $this->assertBookableSlot($setting, $doctor, $hold->starts_at, $heldMinutes);
        $this->assertPhoneLimits($setting, $e164, $doctor->id, $hold->starts_at);

        try {
            $created = $this->bookings->createPending(
                (string) $setting->tenant_id,
                $doctor->id,
                $hold->starts_at->copy(),
                $heldMinutes,
                $name,
                $input['phone'],
                true,
                null,
                $hold,
                $hash,
                ($input['locale'] ?? null) === 'en' ? 'en' : 'ar',
                $ip,
                $address,
                $dateOfBirth,
            );
        } catch (ValidationException $exception) {
            if ($exception instanceof DailyLimitReached) {
                throw $exception;
            }
            throw ValidationException::withMessages(['hold_token' => [__('errors.portal_slot_taken')]]);
        }

        BookingConsent::query()
            ->where('appointment_id', $created['appointment']->id)
            ->update([
                'ip_hash' => hash('sha256', $ip),
                'user_agent_hash' => $userAgent === null ? null : hash('sha256', $userAgent),
            ]);

        $this->noteVolume((string) $setting->tenant_id, $ip);

        return $this->submissionPayload($created['appointment'], $created['manage_token'], $setting);
    }

    /**
     * @return array<string, mixed>
     */
    public function manage(string $token, string $ip): array
    {
        return $this->insideManage($token, $ip, function (BookingManageToken $row): array {
            $row->update(['last_used_at' => now()]);
            $setting = ClinicBookingSetting::query()->first() ?? new ClinicBookingSetting(ClinicBookingSetting::defaults());

            return $this->managePayload($row->appointment()->with('doctor')->firstOrFail(), $setting);
        });
    }

    public function manageCancel(string $token, string $ip): array
    {
        return $this->insideManage($token, $ip, function (BookingManageToken $row): array {
            $updated = $this->bookings->cancel($row->appointment()->firstOrFail(), null, 'patient');
            $setting = ClinicBookingSetting::query()->first() ?? new ClinicBookingSetting(ClinicBookingSetting::defaults());

            return $this->managePayload($updated, $setting);
        });
    }

    /**
     * @return list<array{doctor_public_id: string, doctor_name: string, start_at: string}>
     */
    public function manageSlots(string $token, string $ip, Carbon $from, Carbon $to): array
    {
        return $this->insideManage($token, $ip, function (BookingManageToken $row) use ($from, $to): array {
            $appointment = $row->appointment()->firstOrFail();
            $setting = ClinicBookingSetting::query()->first() ?? new ClinicBookingSetting(ClinicBookingSetting::defaults());

            return $this->slots($setting, $from, $to, $appointment->duration_minutes);
        });
    }

    /**
     * @return array<string, mixed>
     */
    public function manageReschedule(string $token, string $ip, string $doctorPublicId, Carbon $startUtc): array
    {
        return $this->insideManage($token, $ip, function (BookingManageToken $row) use ($doctorPublicId, $startUtc): array {
            $appointment = $row->appointment()->with('doctor')->firstOrFail();
            $setting = ClinicBookingSetting::query()->first() ?? new ClinicBookingSetting(ClinicBookingSetting::defaults());
            $doctor = $this->doctor($doctorPublicId);
            if (! $setting->allow_reschedule_any_doctor && $doctor->id !== $appointment->doctor_id) {
                throw ValidationException::withMessages(['doctor_public_id' => [__('errors.portal_contact_clinic')]]);
            }

            $minutes = (int) $appointment->duration_minutes;
            $this->assertBookableSlot($setting, $doctor, $startUtc, $minutes);

            if ($appointment->status === AppointmentStatus::PENDING_CONFIRMATION) {
                $updated = $this->bookings->movePending($appointment, $doctor->id, $startUtc, $minutes);
            } else {
                $this->bookings->requestReschedule($appointment, $doctor->id, $startUtc, $minutes);
                $updated = $appointment->refresh();
            }

            return $this->managePayload($updated->load('doctor'), $setting);
        });
    }

    public function recordMiss(string $ip): void
    {
        $this->abuse(null, $ip, null, 'manage_miss');
    }

    /**
     * @param  array{token: string, expires_at: Carbon}|array{token: string}  $token
     * @return array{appointment_id: string, manage_token: string, pending_expires_at: ?string, summary: array<string, mixed>}
     */
    /**
     * @param  array{name: string, phone: string, consent: bool, honeypot: string, turnstile_token: ?string, locale?: ?string}  $input
     * @return array{appointment_id: string, manage_token: string, pending_expires_at: ?string, summary: array<string, mixed>}|null
     */
    private function replay(ClinicBookingSetting $setting, ?AppointmentHold $hold, array $input): ?array
    {
        if ($hold === null || $hold->appointment_id === null) {
            return null;
        }

        $e164 = EgyptMobile::tryNormalize($input['phone']);
        if ($e164 === null) {
            return null;
        }

        try {
            $name = $this->cleanName($input['name']);
        } catch (ValidationException) {
            return null;
        }

        $existing = Appointment::query()->find($hold->appointment_id);
        if ($existing === null || ! hash_equals(
            (string) $existing->submission_hash,
            $this->submissionHash((string) $hold->doctor_id, $hold->starts_at, $e164, $name),
        )) {
            return null;
        }

        $token = $this->bookings->reissueManageToken($existing, false);

        return $this->submissionPayload($existing, $token['token'], $setting);
    }

    private function submissionPayload(Appointment $appointment, string $manageToken, ClinicBookingSetting $setting): array
    {
        return [
            'appointment_id' => $appointment->id,
            'manage_token' => $manageToken,
            'pending_expires_at' => $appointment->pending_expires_at?->toIso8601String(),
            'grace_cancel_until' => $appointment->created_at?->copy()->addMinutes(BookingLifecycleService::GRACE_MINUTES)->toIso8601String(),
            'summary' => [
                'name' => $appointment->submitted_name,
                'start_at' => $appointment->scheduled_at->toIso8601String(),
                'timezone' => $setting->timezone ?: $this->hours->clinicTimezone(),
                'phone' => $setting->contact_phone,
                'status' => $appointment->status->value,
            ],
        ];
    }

    /**
     * @return array<string, mixed>
     */
    private function managePayload(Appointment $appointment, ClinicBookingSetting $setting): array
    {
        $pending = $appointment->status === AppointmentStatus::PENDING_CONFIRMATION;
        $scheduled = $appointment->status === AppointmentStatus::SCHEDULED;
        $graceOpen = $appointment->source === 'portal' && $this->withinGrace($appointment);
        $scheduledChange = $scheduled && $this->beforeCutoff($appointment, $setting);

        return [
            'doctor_name' => $appointment->doctor?->name,
            'start_at' => $appointment->scheduled_at->toIso8601String(),
            'timezone' => $setting->timezone ?: $this->hours->clinicTimezone(),
            'status' => $appointment->status->value,
            'phone' => $setting->contact_phone,
            'duration_minutes' => (int) $appointment->duration_minutes,
            'grace_cancel_until' => $appointment->source === 'portal'
                ? $appointment->created_at?->copy()->addMinutes(BookingLifecycleService::GRACE_MINUTES)->toIso8601String()
                : null,
            'can_cancel' => ($pending && $graceOpen) || $scheduledChange,
            'can_reschedule' => ($pending || $scheduledChange) && (int) $appointment->reschedule_count < 3,
        ];
    }

    private function withinGrace(Appointment $appointment): bool
    {
        if ($appointment->created_at === null) {
            return false;
        }

        return now()->lt($appointment->created_at->copy()->addMinutes(BookingLifecycleService::GRACE_MINUTES));
    }

    private function beforeCutoff(Appointment $appointment, ClinicBookingSetting $setting): bool
    {
        $cutoff = $appointment->scheduled_at->copy()->subHours((int) $setting->self_cancel_cutoff_hours);

        return now()->lte($cutoff);
    }

    /**
     * @template T
     *
     * @param  callable(BookingManageToken): T  $callback
     * @return T
     */
    private function insideManage(string $token, string $ip, callable $callback): mixed
    {
        $row = BookingManageToken::query()
            ->withoutGlobalScope('tenant')
            ->where('token_hash', hash('sha256', $token))
            ->whereNull('revoked_at')
            ->where('expires_at', '>', now())
            ->first();

        if ($row === null) {
            $this->recordMiss($ip);
            abort(404, __('errors.portal_unavailable'));
        }

        // A clinic without the portal module has no manage page either.
        if (Tenant::query()->find($row->tenant_id)?->moduleEnabled(ClinicModule::ONLINE_BOOKING) !== true) {
            abort(404, __('errors.portal_unavailable'));
        }

        return TenantContext::run((string) $row->tenant_id, function () use ($row, $callback) {
            return $callback(BookingManageToken::query()->whereKey($row->id)->firstOrFail());
        });
    }

    private function findHold(string $token, string $sessionHash): ?AppointmentHold
    {
        return AppointmentHold::query()
            ->where('session_token_hash', hash('sha256', $token))
            ->where('portal_session_hash', $sessionHash)
            ->where('kind', 'portal_checkout')
            ->first();
    }

    private function doctor(string $publicId): User
    {
        $doctor = $this->bookableDoctors()->firstWhere('public_id', $publicId);
        if (! $doctor instanceof User) {
            throw ValidationException::withMessages(['doctor_public_id' => [__('errors.portal_slot_taken')]]);
        }

        return $doctor;
    }

    /**
     * @return Collection<int, User>
     */
    private function bookableDoctors()
    {
        $tenantId = (string) app(CurrentTenant::class)->id();

        return User::query()
            ->where('is_active', true)
            ->where('accepts_online_booking', true)
            ->where(function ($query) use ($tenantId): void {
                User::constrainUsersWithClinicRole($query, $tenantId, UserRole::DOCTOR->value);
            })
            ->orderBy('name')
            ->get();
    }

    private function slotMinutes(ClinicBookingSetting $setting): int
    {
        $minutes = (int) ($setting->online_slot_minutes ?: ClinicBookingSetting::defaults()['online_slot_minutes']);

        return max(5, min(240, $minutes));
    }

    private function assertBookableSlot(ClinicBookingSetting $setting, User $doctor, Carbon $startUtc, int $minutes): void
    {
        $timezone = $setting->timezone ?: $this->hours->clinicTimezone();
        $local = $startUtc->copy()->timezone($timezone);
        $notice = now()->addMinutes((int) $setting->min_notice_minutes);
        $horizonEnd = now($timezone)->startOfDay()->addDays((int) $setting->max_horizon_days)->endOfDay();
        if ($startUtc->lt($notice) || $local->gt($horizonEnd)) {
            throw ValidationException::withMessages(['start_at' => [__('errors.portal_slot_taken')]]);
        }

        $day = strtolower($local->englishDayOfWeek);
        if (is_array($doctor->working_days) && ! in_array($day, $doctor->working_days, true)) {
            throw ValidationException::withMessages(['start_at' => [__('errors.portal_slot_taken')]]);
        }

        $schedule = $this->hours->resolveForTenant(Tenant::query()->findOrFail($setting->tenant_id));
        if ($this->hours->isAppointmentWithinHours($startUtc, $minutes, $schedule) !== true) {
            throw ValidationException::withMessages(['start_at' => [__('errors.portal_slot_taken')]]);
        }

        $minute = (int) $local->minute;
        if ($minute % 15 !== 0 || (int) $local->second !== 0) {
            throw ValidationException::withMessages(['start_at' => [__('errors.portal_slot_taken')]]);
        }
    }

    private function assertPhoneLimits(ClinicBookingSetting $setting, string $e164, string $doctorId, Carbon $startUtc): void
    {
        $pending = Appointment::query()
            ->where('status', AppointmentStatus::PENDING_CONFIRMATION)
            ->where('submitted_phone_e164', $e164)
            ->count();
        $upcoming = Appointment::query()
            ->where('status', AppointmentStatus::SCHEDULED)
            ->where('scheduled_at', '>', now())
            ->where(function ($query) use ($e164): void {
                $query->where('submitted_phone_e164', $e164)
                    ->orWhereHas('patient', function ($patient) use ($e164): void {
                        $patient->withoutGlobalScope(Patient::PLACEHOLDER_SCOPE)->where('phone_e164', $e164);
                    });
            })
            ->count();

        $duplicate = Appointment::query()
            ->where('doctor_id', $doctorId)
            ->where('scheduled_at', $startUtc)
            ->whereIn('status', [AppointmentStatus::PENDING_CONFIRMATION, AppointmentStatus::SCHEDULED])
            ->where('submitted_phone_e164', $e164)
            ->exists();

        if ($duplicate || $pending >= (int) $setting->max_pending_per_phone || $upcoming >= (int) $setting->max_active_upcoming_per_phone) {
            throw ValidationException::withMessages(['phone' => [__('errors.portal_contact_clinic')]]);
        }
    }

    private function cleanName(string $name): string
    {
        $name = trim(preg_replace('/\s+/u', ' ', $name) ?? '');
        $length = mb_strlen($name);
        if ($length < 2 || $length > 80 || preg_match('/^[\p{L}\p{M} \'\-]+$/u', $name) !== 1) {
            throw ValidationException::withMessages(['patient_name' => [__('errors.portal_name_invalid')]]);
        }

        return $name;
    }

    private function cleanAddress(string $address): ?string
    {
        $clean = trim((string) preg_replace('/\s+/u', ' ', $address));

        return $clean === '' ? null : mb_substr($clean, 0, 255);
    }

    private function submissionHash(string $doctorId, Carbon $start, string $e164, string $name): string
    {
        return hash('sha256', implode('|', [
            $doctorId,
            $start->copy()->utc()->toIso8601String(),
            $e164,
            mb_strtolower($name),
        ]));
    }

    /**
     * @param  list<string>  $doctorIds
     * @return array<string, list<array{start: Carbon, end: Carbon}>>
     */
    private function busyBlocks(array $doctorIds, Carbon $rangeStart, Carbon $rangeEnd): array
    {
        $blocks = [];
        if ($doctorIds === []) {
            return $blocks;
        }

        $appointments = Appointment::query()
            ->whereIn('doctor_id', $doctorIds)
            ->whereNotIn('status', [AppointmentStatus::CANCELLED, AppointmentStatus::EXPIRED, AppointmentStatus::NO_SHOW])
            ->where('scheduled_at', '<', $rangeEnd)
            ->whereRaw("(scheduled_at + (duration_minutes * interval '1 minute')) > ?", [$rangeStart])
            ->get(['doctor_id', 'scheduled_at', 'duration_minutes']);

        foreach ($appointments as $appointment) {
            $blocks[$appointment->doctor_id][] = [
                'start' => $appointment->scheduled_at->copy(),
                'end' => $appointment->scheduled_at->copy()->addMinutes((int) $appointment->duration_minutes),
            ];
        }

        $holds = AppointmentHold::query()
            ->whereIn('doctor_id', $doctorIds)
            ->whereNull('released_at')
            ->where('expires_at', '>', now())
            ->where('starts_at', '<', $rangeEnd)
            ->where('ends_at', '>', $rangeStart)
            ->get(['doctor_id', 'starts_at', 'ends_at']);

        foreach ($holds as $hold) {
            $blocks[$hold->doctor_id][] = [
                'start' => $hold->starts_at->copy(),
                'end' => $hold->ends_at->copy(),
            ];
        }

        return $blocks;
    }

    /**
     * @param  list<array{0: int, 1: int}>  $blocks
     */
    private function overlapsAt(array $blocks, int $startTs, int $minutes): bool
    {
        $endTs = $startTs + ($minutes * 60);
        foreach ($blocks as [$blockStart, $blockEnd]) {
            if ($blockStart < $endTs && $blockEnd > $startTs) {
                return true;
            }
        }

        return false;
    }

    /**
     * @param  list<array{starts_on: string, ends_on: string}>  $closures
     */
    private function dateClosed(string $date, array $closures): bool
    {
        foreach ($closures as $closure) {
            if ($date >= $closure['starts_on'] && $date <= $closure['ends_on']) {
                return true;
            }
        }

        return false;
    }

    /**
     * @param  list<array{weekday: string, start: string, end: string}>  $breaks
     */
    private function hitsBreak(string $day, Carbon $start, int $minutes, array $breaks): bool
    {
        $end = $start->copy()->addMinutes($minutes);
        foreach ($breaks as $break) {
            if ($break['weekday'] !== $day) {
                continue;
            }
            $breakStart = $this->at($start, substr((string) $break['start'], 0, 5));
            $breakEnd = $this->at($start, substr((string) $break['end'], 0, 5));
            if ($start->lt($breakEnd) && $end->gt($breakStart)) {
                return true;
            }
        }

        return false;
    }

    /**
     * @return list<array{starts_on: string, ends_on: string}>
     */
    private function closures(string $tenantId): array
    {
        if (! SchemaColumns::has('clinic_closures', 'id')) {
            return [];
        }

        return DB::table('clinic_closures')
            ->where('tenant_id', $tenantId)
            ->get(['starts_on', 'ends_on'])
            ->map(fn ($row): array => [
                'starts_on' => (string) $row->starts_on,
                'ends_on' => (string) $row->ends_on,
            ])
            ->all();
    }

    /**
     * @return list<array{weekday: string, start: string, end: string}>
     */
    private function breaks(string $tenantId): array
    {
        if (! SchemaColumns::has('clinic_breaks', 'id')) {
            return [];
        }

        return DB::table('clinic_breaks')
            ->where('tenant_id', $tenantId)
            ->get(['weekday', 'start_time', 'end_time'])
            ->map(fn ($row): array => [
                'weekday' => (string) $row->weekday,
                'start' => (string) $row->start_time,
                'end' => (string) $row->end_time,
            ])
            ->all();
    }

    private function at(Carbon $day, string $time): Carbon
    {
        [$hour, $minute] = array_pad(explode(':', $time), 2, '0');

        return $day->copy()->setTime((int) $hour, (int) $minute, 0);
    }

    private function abuse(?string $tenantId, string $ip, ?string $phone, string $kind): void
    {
        AbuseEvent::query()->create([
            'tenant_id' => $tenantId,
            'ip_hash' => hash('sha256', $ip),
            'phone_hash' => $phone === null ? null : hash('sha256', $phone),
            'kind' => $kind,
        ]);
    }

    private function noteVolume(string $tenantId, string $ip): void
    {
        $count = Appointment::query()
            ->where('source', 'portal')
            ->where('created_at', '>=', now()->subHour())
            ->count();
        if ($count >= 60) {
            $this->abuse($tenantId, $ip, null, 'clinic_volume');
        }
    }
}
