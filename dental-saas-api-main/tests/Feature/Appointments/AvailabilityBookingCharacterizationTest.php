<?php

namespace Tests\Feature\Appointments;

use App\Actions\Appointments\BookAppointmentAction;
use App\Enums\AppointmentStatus;
use App\Enums\AppointmentType;
use App\Enums\TreatmentCategory;
use App\Enums\TreatmentScope;
use App\Models\Appointment;
use App\Models\Patient;
use App\Models\Tenant;
use App\Models\TreatmentTemplate;
use App\Models\User;
use App\Rules\AppointmentDoctorAvailable;
use App\Rules\AppointmentPatientAvailable;
use App\Services\ClinicWorkingHoursService;
use App\Support\Appointments\DoctorWorkingDayCheck;
use App\Support\Tenancy\CurrentTenant;
use App\Support\WorkingDay;
use Illuminate\Database\QueryException;
use Illuminate\Support\Carbon;
use Illuminate\Support\Facades\DB;
use PHPUnit\Framework\Attributes\DataProvider;
use Tests\TestCase;

/**
 * Locks the availability and booking behavior that staff use today.
 * These assertions are the contract for the later extraction. They must
 * stay green without a change in what the clinic can book.
 */
class AvailabilityBookingCharacterizationTest extends TestCase
{
    private Tenant $tenant;

    private User $actor;

    private User $doctor;

    private Patient $patient;

    protected function setUp(): void
    {
        parent::setUp();

        $this->tenant = Tenant::factory()->create(['working_hours' => null]);
        app(CurrentTenant::class)->set($this->tenant->id);

        $this->actor = User::factory()->receptionist()->create();
        $this->doctor = User::factory()->doctor()->create(['working_days' => null]);
        $this->patient = Patient::factory()->create(['phone' => '01000000001']);
    }

    protected function tearDown(): void
    {
        Carbon::setTestNow();

        parent::tearDown();
    }

    public function test_missing_working_hours_mean_every_day_is_open_from_09_00_to_21_00(): void
    {
        $schedule = app(ClinicWorkingHoursService::class)->resolveForTenant($this->tenant);

        foreach (WorkingDay::values() as $day) {
            $this->assertTrue($schedule[$day]['is_open']);
            $this->assertSame('09:00', $schedule[$day]['open']);
            $this->assertSame('21:00', $schedule[$day]['close']);
        }
    }

    public function test_clinic_hours_use_cairo_wall_time_in_winter_and_summer(): void
    {
        $winterTen = Carbon::parse('2026-01-15 10:00:00', 'Africa/Cairo');
        $summerTen = Carbon::parse('2026-07-15 10:00:00', 'Africa/Cairo');

        $this->assertSame(120, $winterTen->utcOffset());
        $this->assertSame(180, $summerTen->utcOffset());
        $this->assertSame('08:00', $winterTen->copy()->utc()->format('H:i'));
        $this->assertSame('07:00', $summerTen->copy()->utc()->format('H:i'));

        $hours = app(ClinicWorkingHoursService::class);
        $schedule = $hours->resolveForTenant($this->tenant);

        $this->assertNull($hours->violationMessage($winterTen, 30, $schedule));
        $this->assertNull($hours->violationMessage($summerTen, 30, $schedule));

        $this->assertSame(
            __('clinic.hours.before_open'),
            $hours->violationMessage(Carbon::parse('2026-01-15 08:00:00', 'Africa/Cairo'), 30, $schedule),
        );
        $this->assertSame(
            __('clinic.hours.before_open'),
            $hours->violationMessage(Carbon::parse('2026-07-15 08:00:00', 'Africa/Cairo'), 30, $schedule),
        );
    }

    public function test_clinic_hours_reject_a_closed_day_an_early_start_and_an_end_after_close(): void
    {
        $hours = app(ClinicWorkingHoursService::class);
        $schedule = $hours->defaultSchedule();
        $schedule[WorkingDay::FRIDAY]['is_open'] = false;

        $friday = Carbon::parse('2026-01-16 10:00:00', 'Africa/Cairo');
        $this->assertSame(WorkingDay::FRIDAY, strtolower($friday->englishDayOfWeek));
        $this->assertSame(__('clinic.hours.closed_day'), $hours->violationMessage($friday, 30, $schedule));

        $thursday = Carbon::parse('2026-01-15 08:30:00', 'Africa/Cairo');
        $this->assertSame(__('clinic.hours.before_open'), $hours->violationMessage($thursday, 30, $schedule));

        $endsAtClose = Carbon::parse('2026-01-15 20:30:00', 'Africa/Cairo');
        $this->assertNull($hours->violationMessage($endsAtClose, 30, $schedule));

        $endsAfterClose = Carbon::parse('2026-01-15 20:45:00', 'Africa/Cairo');
        $this->assertSame(__('clinic.hours.after_close'), $hours->violationMessage($endsAfterClose, 30, $schedule));
    }

    public function test_a_doctor_with_null_working_days_can_be_booked_on_any_open_day(): void
    {
        $message = app(DoctorWorkingDayCheck::class)->violationMessage(
            Carbon::parse('2026-01-16 10:00:00', 'Africa/Cairo'),
            $this->doctor->id,
        );

        $this->assertNull($message);
    }

    public function test_a_doctor_cannot_be_booked_on_a_weekday_outside_working_days(): void
    {
        $this->doctor->update(['working_days' => [WorkingDay::SATURDAY, WorkingDay::MONDAY]]);

        $message = app(DoctorWorkingDayCheck::class)->violationMessage(
            Carbon::parse('2026-01-18 10:00:00', 'Africa/Cairo'),
            $this->doctor->id,
        );

        $this->assertSame('sunday', strtolower(Carbon::parse('2026-01-18', 'Africa/Cairo')->englishDayOfWeek));
        $this->assertSame(
            'The selected date is not one of this doctor\'s working days.',
            $message,
        );
    }

    /**
     * @return array<string, array{0: AppointmentStatus, 1: bool}>
     */
    public static function occupancyByStatus(): array
    {
        return [
            'scheduled blocks' => [AppointmentStatus::SCHEDULED, true],
            'checked_in blocks' => [AppointmentStatus::CHECKED_IN, true],
            'in_progress blocks' => [AppointmentStatus::IN_PROGRESS, true],
            'completed blocks' => [AppointmentStatus::COMPLETED, true],
            'cancelled does not block' => [AppointmentStatus::CANCELLED, false],
            'no_show does not block' => [AppointmentStatus::NO_SHOW, false],
        ];
    }

    #[DataProvider('occupancyByStatus')]
    public function test_doctor_overlap_follows_the_current_status_set(AppointmentStatus $status, bool $blocks): void
    {
        $start = Carbon::parse('2026-01-15 10:00:00', 'Africa/Cairo')->utc();
        Appointment::factory()->create([
            'patient_id' => $this->patient->id,
            'doctor_id' => $this->doctor->id,
            'created_by' => $this->actor->id,
            'scheduled_at' => $start,
            'duration_minutes' => 30,
            'status' => $status,
        ]);

        $message = $this->doctorConflict($start, 30);

        if ($blocks) {
            $this->assertSame(__('errors.doctor_slot_taken'), $message);
        } else {
            $this->assertNull($message);
        }
    }

    #[DataProvider('occupancyByStatus')]
    public function test_patient_overlap_follows_the_same_status_set(AppointmentStatus $status, bool $blocks): void
    {
        $start = Carbon::parse('2026-01-15 10:00:00', 'Africa/Cairo')->utc();
        $otherDoctor = User::factory()->doctor()->create();
        Appointment::factory()->create([
            'patient_id' => $this->patient->id,
            'doctor_id' => $otherDoctor->id,
            'created_by' => $this->actor->id,
            'scheduled_at' => $start,
            'duration_minutes' => 30,
            'status' => $status,
        ]);

        $message = $this->patientConflict($start, 30);

        if ($blocks) {
            $this->assertSame(__('errors.patient_slot_taken'), $message);
        } else {
            $this->assertNull($message);
        }
    }

    public function test_an_appointment_does_not_block_itself_when_it_is_ignored(): void
    {
        $start = Carbon::parse('2026-01-15 10:00:00', 'Africa/Cairo')->utc();
        $appointment = Appointment::factory()->create([
            'patient_id' => $this->patient->id,
            'doctor_id' => $this->doctor->id,
            'created_by' => $this->actor->id,
            'scheduled_at' => $start,
            'duration_minutes' => 30,
            'status' => AppointmentStatus::SCHEDULED,
        ]);

        $this->assertNull($this->doctorConflict($start, 30, $appointment->id));
        $this->assertNull($this->patientConflict($start, 30, $appointment->id));
    }

    public function test_a_slot_that_starts_when_the_previous_one_ends_is_free(): void
    {
        $start = Carbon::parse('2026-01-15 10:00:00', 'Africa/Cairo')->utc();
        Appointment::factory()->create([
            'patient_id' => $this->patient->id,
            'doctor_id' => $this->doctor->id,
            'created_by' => $this->actor->id,
            'scheduled_at' => $start,
            'duration_minutes' => 30,
            'status' => AppointmentStatus::SCHEDULED,
        ]);

        $next = $start->copy()->addMinutes(30);

        $this->assertNull($this->doctorConflict($next, 30));
    }

    public function test_past_scheduled_at_is_rejected_and_there_is_no_sixty_minute_notice(): void
    {
        Carbon::setTestNow(Carbon::parse('2026-01-15 10:00:00', 'Africa/Cairo')->utc());

        $action = app(BookAppointmentAction::class);
        $validator = validator([], []);
        $action->appendSlotErrors($validator, $this->tenant->id, [
            'patient_id' => $this->patient->id,
            'doctor_id' => $this->doctor->id,
            'scheduled_at' => Carbon::parse('2026-01-15 09:00:00', 'Africa/Cairo')->utc()->toIso8601String(),
            'duration_minutes' => 30,
        ]);

        $this->assertSame(
            ['The scheduled time must be in the future.'],
            $validator->errors()->get('scheduled_at'),
        );

        $soon = $action->execute([
            'patient_id' => $this->patient->id,
            'doctor_id' => $this->doctor->id,
            'scheduled_at' => Carbon::parse('2026-01-15 10:15:00', 'Africa/Cairo')->utc()->toIso8601String(),
            'duration_minutes' => 30,
            'appointment_type' => AppointmentType::CONSULTATION->value,
        ], $this->actor);

        $this->assertSame(AppointmentStatus::SCHEDULED, $soon->status);
        $this->assertSame($this->actor->id, $soon->created_by);
        $this->assertSame(30, $soon->duration_minutes);
    }

    public function test_omitted_duration_is_copied_from_the_treatment_template(): void
    {
        Carbon::setTestNow(Carbon::parse('2026-01-15 10:00:00', 'Africa/Cairo')->utc());

        $template = TreatmentTemplate::query()->create([
            'name_ar' => 'كشف',
            'name_en' => 'Consult',
            'category' => TreatmentCategory::VISIT,
            'scope' => TreatmentScope::FULL_MOUTH,
            'default_price' => 150,
            'estimated_duration_minutes' => 45,
            'is_active' => true,
        ]);

        $appointment = app(BookAppointmentAction::class)->execute([
            'patient_id' => $this->patient->id,
            'doctor_id' => $this->doctor->id,
            'scheduled_at' => Carbon::parse('2026-01-15 11:00:00', 'Africa/Cairo')->utc()->toIso8601String(),
            'service_id' => $template->id,
            'appointment_type' => AppointmentType::CONSULTATION->value,
        ], $this->actor);

        $this->assertSame(45, $appointment->duration_minutes);
        $this->assertSame('150.00', $appointment->fee);
        $this->assertSame(AppointmentStatus::SCHEDULED, $appointment->status);
        $this->assertSame($this->actor->id, $appointment->created_by);
    }

    public function test_the_database_rejects_two_overlapping_scheduled_rows_for_one_doctor(): void
    {
        $start = Carbon::parse('2026-01-15 10:00:00', 'Africa/Cairo')->utc();
        $this->insertAppointment($start, AppointmentStatus::SCHEDULED, $this->patient);

        $other = Patient::factory()->create(['phone' => '01000000002']);

        try {
            DB::transaction(function () use ($start, $other): void {
                $this->insertAppointment($start, AppointmentStatus::SCHEDULED, $other);
            });
            $this->fail('Overlapping scheduled rows were inserted.');
        } catch (QueryException $exception) {
            $this->assertSame('23P01', $exception->getCode());
        }
    }

    public function test_the_database_allows_a_scheduled_row_that_overlaps_only_a_checked_in_row(): void
    {
        $start = Carbon::parse('2026-01-15 10:00:00', 'Africa/Cairo')->utc();
        $this->insertAppointment($start, AppointmentStatus::CHECKED_IN, $this->patient);

        $other = Patient::factory()->create(['phone' => '01000000003']);
        $overlapping = $this->insertAppointment($start, AppointmentStatus::SCHEDULED, $other);

        $this->assertNotNull($overlapping->id);
        $this->assertSame(AppointmentStatus::SCHEDULED, $overlapping->status);
    }

    private function doctorConflict(Carbon $start, int $duration, ?string $ignoreId = null): ?string
    {
        return (new AppointmentDoctorAvailable(
            tenantId: $this->tenant->id,
            doctorId: $this->doctor->id,
            scheduledAt: $start,
            durationMinutes: $duration,
            ignoreAppointmentId: $ignoreId,
        ))->conflictMessage();
    }

    private function patientConflict(Carbon $start, int $duration, ?string $ignoreId = null): ?string
    {
        $message = null;
        (new AppointmentPatientAvailable(
            tenantId: $this->tenant->id,
            patientId: $this->patient->id,
            scheduledAt: $start,
            durationMinutes: $duration,
            ignoreAppointmentId: $ignoreId,
        ))->validate('patient_id', null, function (string $failure) use (&$message): void {
            $message = $failure;
        });

        return $message;
    }

    private function insertAppointment(Carbon $start, AppointmentStatus $status, Patient $patient): Appointment
    {
        return Appointment::query()->create([
            'patient_id' => $patient->id,
            'doctor_id' => $this->doctor->id,
            'created_by' => $this->actor->id,
            'scheduled_at' => $start,
            'duration_minutes' => 30,
            'status' => $status,
            'appointment_type' => AppointmentType::CONSULTATION,
        ]);
    }
}
