<?php

namespace App\Services;

use App\Billing\Domain\InvoiceItemStateResolver;
use App\Billing\Queries\InvoiceItemFactsReader;
use App\Billing\Queries\InvoiceItemStateSql;
use App\Enums\AppointmentStatus;
use App\Enums\AuditAction;
use App\Enums\ConsentStatus;
use App\Enums\FinancialStatus;
use App\Enums\InvoiceStatus;
use App\Enums\PatientTreatmentStatus;
use App\Enums\TreatmentCategory;
use App\Enums\TreatmentInvoiceSyncIntent;
use App\Enums\TreatmentPriority;
use App\Enums\TreatmentScope;
use App\Enums\TreatmentSessionStatus;
use App\Enums\TreatmentToothStatus;
use App\Enums\TreatmentType;
use App\Enums\UserRole;
use App\Models\Appointment;
use App\Models\AuditLog;
use App\Models\Invoice;
use App\Models\InvoiceItem;
use App\Models\PatientTreatment;
use App\Models\PatientTreatmentTooth;
use App\Models\TreatmentPlan;
use App\Models\TreatmentSession;
use App\Models\TreatmentTemplate;
use App\Models\User;
use App\Support\Billing\InvoiceFinancials;
use App\Support\ToothNumber;
use App\Treasury\Money;
use Illuminate\Contracts\Pagination\LengthAwarePaginator;
use Illuminate\Support\Collection;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Gate;
use Illuminate\Validation\ValidationException;
use Symfony\Component\HttpKernel\Exception\AccessDeniedHttpException;

class PatientTreatmentService
{
    public function __construct(private readonly InvoiceService $invoiceService) {}

    public function list(array $filters = [], int $perPage = 15): LengthAwarePaginator
    {
        $query = PatientTreatment::query()->with($this->listRelations());

        if (! empty($filters['patient_id'])) {
            $query->where('patient_id', $filters['patient_id']);
        }

        if (! empty($filters['status'])) {
            $query->where('clinical_status', $filters['status']);
        }

        if (! empty($filters['clinical_status'])) {
            $query->where('clinical_status', $filters['clinical_status']);
        }

        if (! empty($filters['dentist_id'])) {
            $query->where('dentist_id', $filters['dentist_id']);
        }

        if (! empty($filters['treatment_plan_id'])) {
            $query->where('treatment_plan_id', $filters['treatment_plan_id']);
        }

        return $query->latest()->paginate($perPage);
    }

    public function createFromTemplate(array $data, User $actor): PatientTreatment
    {
        return DB::transaction(function () use ($data, $actor) {
            /** @var TreatmentTemplate $template */
            $template = TreatmentTemplate::query()->findOrFail($data['treatment_template_id']);

            if ($template->category === TreatmentCategory::VISIT) {
                throw ValidationException::withMessages([
                    'treatment_template_id' => 'Visit services cannot be used to create a patient treatment.',
                ]);
            }

            $scope = $template->scope;
            $toothNumbers = $this->normalizeToothNumbers($data['tooth_numbers'] ?? []);
            $this->assertScopeToothRules($scope, $toothNumbers);

            if (array_key_exists('agreed_price', $data) && $data['agreed_price'] !== null) {
                $defaultFormatted = number_format((float) $template->default_price, 2, '.', '');
                $requestedFormatted = number_format((float) $data['agreed_price'], 2, '.', '');
                if ($requestedFormatted !== $defaultFormatted && ! Gate::forUser($actor)->allows('canChangePrice')) {
                    throw new AccessDeniedHttpException('You are not allowed to change treatment prices.');
                }
            }

            $unitPrice = array_key_exists('agreed_price', $data) && $data['agreed_price'] !== null
                ? $data['agreed_price']
                : $template->default_price;

            $patientId = (string) $data['patient_id'];

            if (! empty($data['treatment_plan_id'])) {
                $plan = TreatmentPlan::query()->find($data['treatment_plan_id']);
                if ($plan === null || (string) $plan->patient_id !== $patientId) {
                    throw ValidationException::withMessages([
                        'treatment_plan_id' => 'The treatment plan does not belong to this patient.',
                    ]);
                }
            }

            if (! empty($data['appointment_id'])) {
                $appointment = Appointment::query()->find($data['appointment_id']);
                if ($appointment === null || (string) $appointment->patient_id !== $patientId) {
                    throw ValidationException::withMessages([
                        'appointment_id' => 'The appointment does not belong to this patient.',
                    ]);
                }
            }

            $dentistId = $data['_dentist_id'] ?? $this->resolveDentistForNewTreatment(
                $actor,
                (string) $data['patient_id'],
                $data['appointment_id'] ?? null
            );

            $treatment = PatientTreatment::create([
                'patient_id' => $data['patient_id'],
                'treatment_plan_id' => $data['treatment_plan_id'] ?? null,
                'treatment_template_id' => $template->id,
                'scope' => $scope,
                'scope_detail' => $data['scope_detail'] ?? null,
                'agreed_price' => $unitPrice,
                'clinical_status' => PatientTreatmentStatus::PLANNED,
                'financial_status' => FinancialStatus::UNPAID,
                'consent_status' => $data['consent_status'] ?? ConsentStatus::NOT_REQUIRED,
                'consent_document_ref' => $data['consent_document_ref'] ?? null,
                'parent_treatment_id' => $data['parent_treatment_id'] ?? null,
                'treatment_type' => $data['treatment_type'] ?? TreatmentType::ORIGINAL,
                'dentist_id' => $dentistId,
                'diagnosis' => $data['diagnosis'] ?? null,
                'priority' => $data['priority'] ?? TreatmentPriority::ROUTINE->value,
                'notes' => $data['notes'] ?? null,
                'created_by' => $actor->id,
            ]);

            if ($scope === TreatmentScope::TOOTH) {
                $this->createTeeth($treatment, $toothNumbers, (string) $unitPrice);
            }

            $treatment = $this->freshTreatment($treatment);
            $this->invoiceService->createInitialInvoiceForTreatment(
                $treatment,
                $actor->id,
                isset($data['appointment_id']) ? (string) $data['appointment_id'] : null,
            );
            $this->invoiceService->recomputeFinancialStatus($treatment);

            return $this->freshTreatment($treatment);
        });
    }

    public function update(PatientTreatment $treatment, array $data, User $user): PatientTreatment
    {
        return DB::transaction(function () use ($treatment, $data, $user) {
            $treatment = $this->lockInvoicesThenTreatment($treatment);
            if (array_key_exists('treatment_plan_id', $data)
                && $data['treatment_plan_id'] !== null
                && $data['treatment_plan_id'] !== ''
                && (string) $data['treatment_plan_id'] !== (string) $treatment->treatment_plan_id) {
                $plan = TreatmentPlan::query()->find($data['treatment_plan_id']);
                if ($plan === null || (string) $plan->patient_id !== (string) $treatment->patient_id) {
                    throw ValidationException::withMessages([
                        'treatment_plan_id' => 'The treatment plan does not belong to this patient.',
                    ]);
                }
            }

            $toothNumbers = array_key_exists('tooth_numbers', $data)
                ? $this->normalizeToothNumbers($data['tooth_numbers'])
                : null;
            unset(
                $data['tooth_numbers'],
                $data['tooth_number'],
                $data['status'],
                $data['doctor_id'],
                $data['actual_price'],
                $data['clinical_status'],
                $data['financial_status'],
                $data['cancellation_reason'],
            );

            if (array_key_exists('agreed_price', $data)) {
                $this->applyUnitPriceChange($treatment, (float) $data['agreed_price'], $user);
                unset($data['agreed_price']);
            }

            $allowed = collect($data)->only([
                'treatment_plan_id',
                'dentist_id',
                'diagnosis',
                'priority',
                'notes',
                'consent_status',
                'consent_document_ref',
                'scope_detail',
            ])->all();

            if ($allowed !== []) {
                $treatment->update($allowed);
            }

            if ($toothNumbers !== null) {
                if ($treatment->scope !== TreatmentScope::TOOTH) {
                    throw ValidationException::withMessages([
                        'tooth_numbers' => 'Tooth numbers cannot be changed for this treatment scope.',
                    ]);
                }
                $this->assertScopeToothRules($treatment->scope, $toothNumbers);
                $previousToothCount = $treatment->teeth()->count();
                $this->syncTeeth($treatment, $toothNumbers, (string) $treatment->agreed_price);
                $this->invoiceService->syncTreatmentInvoiceItems(
                    $treatment,
                    count($toothNumbers) < $previousToothCount
                        ? TreatmentInvoiceSyncIntent::BillableReduction
                        : TreatmentInvoiceSyncIntent::PricingChange,
                );
            }

            return $this->freshTreatment($treatment);
        }, 3);
    }

    public function updateClinicalStatus(PatientTreatment $treatment, array $data, string $userId): PatientTreatment
    {
        return DB::transaction(function () use ($treatment, $data, $userId) {
            $treatment = $this->lockInvoicesThenTreatment($treatment);
            $this->applyClinicalStatus($treatment, $data);
            $this->invoiceService->reconcileTreatmentInvoiceTotals($treatment);
            unset($userId);

            return $this->freshTreatment($treatment);
        }, 3);
    }

    /**
     * @param  array{teeth: array<int, array{tooth_number: string, status?: string, price?: float|int|string}>}  $data
     */
    public function updateTeeth(PatientTreatment $treatment, array $data, User $user): PatientTreatment
    {
        return DB::transaction(function () use ($treatment, $data, $user) {
            $treatment = $this->lockInvoicesThenTreatment($treatment);
            if ($treatment->scope !== TreatmentScope::TOOTH) {
                throw ValidationException::withMessages([
                    'teeth' => 'Per-tooth updates apply only to tooth-scoped treatments.',
                ]);
            }

            $treatment->load('teeth');
            $byNumber = $treatment->teeth->keyBy(fn (PatientTreatmentTooth $t) => (string) $t->tooth_number);
            $billableReduction = false;

            foreach ($data['teeth'] as $index => $row) {
                $number = (string) $row['tooth_number'];
                /** @var PatientTreatmentTooth|null $tooth */
                $tooth = $byNumber->get($number);
                if ($tooth === null) {
                    throw ValidationException::withMessages([
                        "teeth.{$index}.tooth_number" => "Tooth {$number} is not part of this treatment.",
                    ]);
                }

                $previousStatus = $tooth->status;

                if (isset($row['status'])) {
                    $newStatus = TreatmentToothStatus::from((string) $row['status']);
                    if ($newStatus === TreatmentToothStatus::SKIPPED && $previousStatus !== $newStatus) {
                        $billableReduction = true;
                    }
                    if ($previousStatus === TreatmentToothStatus::DONE && $newStatus !== TreatmentToothStatus::DONE) {
                        if (! $this->userCanRevertDoneTooth($user)) {
                            throw new AccessDeniedHttpException('Only owners and doctors may reopen a completed tooth.');
                        }
                    }
                    $tooth->status = $newStatus;
                    if ($newStatus === TreatmentToothStatus::DONE) {
                        $tooth->completed_at = now();
                    } elseif ($previousStatus === TreatmentToothStatus::DONE) {
                        $tooth->completed_at = null;
                    }
                }

                if (isset($row['price'])) {
                    if (! Gate::forUser($user)->allows('canChangePrice')) {
                        throw new AccessDeniedHttpException('You are not allowed to change treatment prices.');
                    }
                    if ($tooth->status === TreatmentToothStatus::DONE) {
                        throw ValidationException::withMessages([
                            "teeth.{$index}.price" => 'Price cannot be changed for a completed tooth.',
                        ]);
                    }

                    $oldPrice = (string) $tooth->price;
                    $newPrice = number_format((float) $row['price'], 2, '.', '');
                    if ($oldPrice !== $newPrice) {
                        $tooth->price = $newPrice;
                        $this->logToothPriceChange($treatment, $number, $oldPrice, $newPrice, $user);
                    }
                }

                $tooth->save();
            }

            $this->recomputeClinicalStatus($treatment, $user->id);
            $treatment->refresh();
            $this->invoiceService->syncTreatmentInvoiceItems(
                $treatment,
                $billableReduction
                    ? TreatmentInvoiceSyncIntent::BillableReduction
                    : TreatmentInvoiceSyncIntent::PricingChange,
            );
            // After the sync, so a paid invoice still refuses the skip before anything else changes.
            $this->invoiceService->reconcileTreatmentInvoiceTotals($treatment);

            return $this->freshTreatment($treatment);
        }, 3);
    }

    public function delete(PatientTreatment $treatment): void
    {
        DB::transaction(function () use ($treatment) {
            $treatment = $this->lockInvoicesThenTreatment($treatment);
            $this->assertTreatmentCanBeDeleted($treatment);
            $this->invoiceService->removeUnpaidInvoicesForTreatment($treatment);
            $treatment->delete();
        }, 3);
    }

    /**
     * The treatment's invoices first (in InvoiceService::lockOrder), then the
     * treatment row. A payment locks its invoice and then updates the financial
     * status of that invoice's treatments, so a treatment edit that reprices or
     * removes invoice lines must take the two locks in the same order.
     * Relations the caller had loaded are loaded again, fresh.
     */
    private function lockInvoicesThenTreatment(PatientTreatment $treatment): PatientTreatment
    {
        $invoiceIds = InvoiceService::lockOrder(InvoiceItem::withTrashed()
            ->where('patient_treatment_id', $treatment->id)
            ->pluck('invoice_id'));

        foreach ($invoiceIds as $invoiceId) {
            Invoice::withTrashed()->whereKey($invoiceId)->lockForUpdate()->first();
        }

        /** @var PatientTreatment $locked */
        $locked = PatientTreatment::query()->whereKey($treatment->id)->lockForUpdate()->firstOrFail();
        $locked->load(array_keys($treatment->getRelations()));

        return $locked;
    }

    public function retreat(PatientTreatment $treatment, array $data, string $userId): PatientTreatment
    {
        return DB::transaction(function () use ($treatment, $data, $userId) {
            // Read the parent's price from the model the caller passed: the lock below reloads the row.
            $parentAgreedPrice = $treatment->getAttributes()['agreed_price'] ?? null;
            $treatment = $this->lockInvoicesThenTreatment($treatment);
            $treatment->loadMissing('template');

            $unitPrice = array_key_exists('agreed_price', $data) && $data['agreed_price'] !== null
                ? $data['agreed_price']
                : ($parentAgreedPrice !== null
                    ? $parentAgreedPrice
                    : ($treatment->template !== null ? $treatment->template->default_price : null));

            // A cancelled treatment was never carried out: there is nothing to redo, and
            // relabelling it as failed would rewrite its history.
            if ($this->clinical($treatment) === PatientTreatmentStatus::CANCELLED) {
                throw ValidationException::withMessages([
                    'clinical_status' => 'A cancelled treatment cannot be retreated.',
                ]);
            }

            if (! empty($data['dentist_id'])) {
                $this->assertActiveTreatingClinician((string) $data['dentist_id'], (string) $treatment->tenant_id);
            }

            if ($this->clinical($treatment) !== PatientTreatmentStatus::FAILED) {
                PatientTreatment::query()
                    ->whereKey($treatment->id)
                    ->update(['clinical_status' => PatientTreatmentStatus::FAILED]);
            }

            $payload = [
                'patient_id' => $treatment->patient_id,
                'treatment_plan_id' => $data['treatment_plan_id'] ?? $treatment->treatment_plan_id,
                'treatment_template_id' => $data['treatment_template_id'] ?? $treatment->treatment_template_id,
                'agreed_price' => $unitPrice,
                '_dentist_id' => $data['dentist_id'] ?? $treatment->dentist_id,
                'diagnosis' => $data['diagnosis'] ?? $treatment->diagnosis,
                'priority' => $data['priority'] ?? $treatment->priority->value,
                'notes' => $data['notes'] ?? null,
                'consent_status' => $data['consent_status'] ?? $treatment->consent_status->value,
                'scope_detail' => $data['scope_detail'] ?? $treatment->scope_detail,
                'parent_treatment_id' => $treatment->id,
                'treatment_type' => TreatmentType::RETREATMENT->value,
                'tooth_numbers' => $data['tooth_numbers'] ?? $treatment->teeth()->pluck('tooth_number')->all(),
            ];

            /** @var User $actor */
            $actor = User::query()->findOrFail($userId);

            return $this->createFromTemplate($payload, $actor);
        });
    }

    private function resolveDentistForNewTreatment(User $actor, string $patientId, ?string $appointmentId): string
    {
        if ($actor->hasAnyClinicRole([UserRole::DOCTOR, UserRole::OWNER])) {
            return $actor->id;
        }

        if ($appointmentId === null || $appointmentId === '') {
            throw ValidationException::withMessages([
                'appointment_id' => 'A treating dentist is required. Provide appointment_id for this visit or sign in as a doctor.',
            ]);
        }

        /** @var Appointment|null $appointment */
        $appointment = Appointment::query()->find($appointmentId);
        if ($appointment === null) {
            throw ValidationException::withMessages([
                'appointment_id' => 'The selected appointment is invalid.',
            ]);
        }

        if ((string) $appointment->patient_id !== $patientId) {
            throw ValidationException::withMessages([
                'appointment_id' => 'The appointment does not belong to this patient.',
            ]);
        }

        if (in_array($appointment->status, [AppointmentStatus::CANCELLED, AppointmentStatus::NO_SHOW], true)) {
            throw ValidationException::withMessages([
                'appointment_id' => 'Cannot use a cancelled or no-show appointment to assign a treating dentist.',
            ]);
        }

        if ($appointment->doctor_id === null) {
            throw ValidationException::withMessages([
                'appointment_id' => 'The selected appointment has no assigned doctor.',
            ]);
        }

        $doctorId = (string) $appointment->doctor_id;
        $this->assertActiveTreatingClinician($doctorId, (string) $actor->tenant_id, 'appointment_id', doctorsOnly: true);

        return $doctorId;
    }

    private function resolveDentistForNewSession(PatientTreatment $treatment, string $userId): ?string
    {
        /** @var User|null $actor */
        $actor = User::query()->find($userId);
        if (
            $actor !== null
            && $actor->is_active
            && $actor->hasAnyClinicRole([UserRole::DOCTOR])
        ) {
            return $actor->id;
        }

        return $treatment->dentist_id;
    }

    private function assertActiveTreatingClinician(
        string $userId,
        string $tenantId,
        string $errorKey = 'dentist_id',
        bool $doctorsOnly = false,
    ): void {
        /** @var User|null $user */
        $user = User::query()
            ->where('id', $userId)
            ->where('tenant_id', $tenantId)
            ->where('is_active', true)
            ->first();

        $allowedRoles = $doctorsOnly
            ? [UserRole::DOCTOR]
            : [UserRole::DOCTOR, UserRole::OWNER];

        if ($user === null || ! $user->hasAnyClinicRole($allowedRoles)) {
            throw ValidationException::withMessages([
                $errorKey => 'The selected user is not an active doctor in this clinic.',
            ]);
        }
    }

    /**
     * @return array{session: TreatmentSession}
     */
    public function createSession(PatientTreatment $treatment, array $data, string $userId): array
    {
        return DB::transaction(function () use ($treatment, $data, $userId) {
            $clinical = $this->clinical($treatment);
            if ($clinical->isTerminal()) {
                throw ValidationException::withMessages([
                    'session' => 'Cannot add a session to a cancelled or failed treatment.',
                ]);
            }

            $toothNumbers = $this->validateSessionToothNumbers($treatment, $data['tooth_numbers'] ?? null);

            $explicitDentist = array_key_exists('dentist_id', $data)
                && $data['dentist_id'] !== null
                && $data['dentist_id'] !== '';
            $dentistId = $explicitDentist
                ? (string) $data['dentist_id']
                : $this->resolveDentistForNewSession($treatment, $userId);
            if ($dentistId !== null && $dentistId !== '') {
                $this->assertActiveTreatingClinician(
                    (string) $dentistId,
                    (string) $treatment->tenant_id,
                    doctorsOnly: $explicitDentist,
                );
            }

            if (! empty($data['appointment_id'])) {
                $appointment = Appointment::query()->find($data['appointment_id']);
                if ($appointment === null || (string) $appointment->patient_id !== (string) $treatment->patient_id) {
                    throw ValidationException::withMessages([
                        'appointment_id' => 'The appointment does not belong to this patient.',
                    ]);
                }
            }

            $session = $treatment->sessions()->create([
                'appointment_id' => $data['appointment_id'] ?? null,
                'dentist_id' => $dentistId,
                'session_date' => $data['session_date'] ?? now(),
                'status' => $data['status'] ?? TreatmentSessionStatus::SCHEDULED,
                'notes' => $data['notes'] ?? null,
                'tooth_numbers' => $toothNumbers,
            ]);

            $this->afterSessionMutation($session->fresh(['treatment.teeth']), $userId);

            return [
                'session' => $session->fresh(['dentist', 'appointment']),
            ];
        });
    }

    /**
     * @return array{session: TreatmentSession}
     */
    public function updateSession(TreatmentSession $session, array $data, string $userId): array
    {
        return DB::transaction(function () use ($session, $data, $userId) {
            $session->load(['treatment.teeth']);
            $previous = $this->sessionStatus($session);

            if (array_key_exists('tooth_numbers', $data)) {
                $data['tooth_numbers'] = $this->validateSessionToothNumbers($session->treatment, $data['tooth_numbers']);
            }

            if (array_key_exists('dentist_id', $data) && $data['dentist_id'] !== null && $data['dentist_id'] !== '') {
                $this->assertActiveTreatingClinician((string) $data['dentist_id'], (string) $session->tenant_id, doctorsOnly: true);
            }

            if (array_key_exists('appointment_id', $data)
                && ! empty($data['appointment_id'])
                && (string) $data['appointment_id'] !== (string) $session->appointment_id) {
                $appointment = Appointment::query()->find($data['appointment_id']);
                if ($appointment === null || (string) $appointment->patient_id !== (string) $session->treatment->patient_id) {
                    throw ValidationException::withMessages([
                        'appointment_id' => 'The appointment does not belong to this patient.',
                    ]);
                }
            }

            $session->update(collect($data)->only([
                'appointment_id',
                'dentist_id',
                'session_date',
                'status',
                'notes',
                'tooth_numbers',
            ])->all());

            $session->refresh();
            $current = $this->sessionStatus($session);
            if ($previous !== TreatmentSessionStatus::COMPLETED && $current === TreatmentSessionStatus::COMPLETED) {
                $this->promotePlannedTeethOnSessionComplete($session);
            }

            $this->recomputeClinicalStatus($session->treatment, $userId);

            return [
                'session' => $session->fresh(['dentist', 'appointment']),
            ];
        });
    }

    public function syncSessionDentistsFromAppointmentDoctor(string $appointmentId, string $dentistId): void
    {
        TreatmentSession::query()
            ->where('appointment_id', $appointmentId)
            ->where('status', TreatmentSessionStatus::SCHEDULED)
            ->update(['dentist_id' => $dentistId]);
    }

    public function syncSessionsFromAppointment(string $appointmentId, TreatmentSessionStatus $status, string $userId): void
    {
        $sessions = TreatmentSession::query()
            ->where('appointment_id', $appointmentId)
            ->where('status', TreatmentSessionStatus::SCHEDULED)
            ->with(['treatment.teeth'])
            ->get();

        foreach ($sessions as $session) {
            $previous = $this->sessionStatus($session);
            $session->update(['status' => $status]);
            if ($previous !== TreatmentSessionStatus::COMPLETED && $status === TreatmentSessionStatus::COMPLETED) {
                $this->promotePlannedTeethOnSessionComplete($session);
            }
            $this->recomputeClinicalStatus($session->treatment, $userId);
        }
    }

    public function attachTreatmentsToAppointment(string $appointmentId, array $treatmentIds, string $dentistId, string $sessionDate, string $userId): void
    {
        $appointment = Appointment::query()->find($appointmentId);
        $found = PatientTreatment::query()->whereIn('id', $treatmentIds)->get()->keyBy('id');
        $treatments = [];

        foreach ($treatmentIds as $treatmentId) {
            $treatment = $found->get($treatmentId);
            if (! $treatment) {
                continue;
            }

            if ($appointment === null || (string) $treatment->patient_id !== (string) $appointment->patient_id) {
                throw ValidationException::withMessages([
                    'patient_treatment_ids' => 'The treatment does not belong to this appointment\'s patient.',
                ]);
            }

            $treatments[] = $treatment;
        }

        // One query for the sessions this appointment already has, not one per treatment.
        $alreadyLinked = TreatmentSession::query()
            ->where('appointment_id', $appointmentId)
            ->whereIn('patient_treatment_id', array_map(fn (PatientTreatment $treatment) => $treatment->id, $treatments))
            ->pluck('patient_treatment_id')
            ->map(fn ($id) => (string) $id)
            ->all();

        foreach ($treatments as $treatment) {
            if (in_array((string) $treatment->id, $alreadyLinked, true)) {
                continue;
            }

            $this->createSession($treatment, [
                'appointment_id' => $appointmentId,
                'dentist_id' => $dentistId,
                'session_date' => $sessionDate,
                'status' => TreatmentSessionStatus::SCHEDULED->value,
            ], $userId);
            $alreadyLinked[] = (string) $treatment->id;
        }
    }

    public function getInvoiceSummary(PatientTreatment $treatment): array
    {
        // Voided lines are history: they keep their price but are no longer billed
        // (same rule as InvoiceService::recomputeFinancialStatus).
        $items = InvoiceItem::query()
            ->where('patient_treatment_id', $treatment->id)
            ->whereNull('voided_at')
            ->get();

        $invoiceIds = $items->pluck('invoice_id')->unique();
        $invoices = Invoice::query()->whereIn('id', $invoiceIds)->with(['payments', 'refunds'])->get()->keyBy('id');

        $totalBilled = (float) Money::sum($items->map(
            fn ($item) => bcmul((string) $item->price, (string) (int) $item->quantity, 2)
        ));
        $totalPaid = $this->allocatedPaidAmount($items, $invoices);

        $activeLine = fn ($q) => $q->where('patient_treatment_id', $treatment->id)->whereNull('voided_at');

        $primaryInvoice = Invoice::query()
            ->whereHas('items', $activeLine)
            ->whereIn('status', [InvoiceStatus::UNPAID, InvoiceStatus::PARTIAL])
            ->latest()
            ->first();
        $openInvoiceExists = $primaryInvoice !== null;

        if (! $primaryInvoice) {
            $primaryInvoice = Invoice::query()
                ->whereHas('items', fn ($q) => $q->where('patient_treatment_id', $treatment->id))
                ->latest()
                ->first();
        }

        return [
            'patient_treatment_id' => $treatment->id,
            'invoice_id' => $primaryInvoice?->id,
            'total_billed' => $totalBilled,
            'total_paid' => $totalPaid,
            'outstanding' => $this->allocatedOutstanding($items, $invoices),
            'has_open_invoice' => $openInvoiceExists,
            'financial_status' => $treatment->financial_status,
        ];
    }

    public function nextForPatient(string $patientId): ?PatientTreatment
    {
        $open = PatientTreatment::query()
            ->with($this->listRelations())
            ->where('patient_id', $patientId)
            ->where('clinical_status', PatientTreatmentStatus::IN_PROGRESS)
            ->get();

        if ($open->isEmpty()) {
            return null;
        }

        return $open->sortBy(function (PatientTreatment $treatment) {
            if ($treatment->started_at !== null) {
                return $treatment->started_at->timestamp;
            }

            return $treatment->created_at->timestamp;
        })->first();
    }

    public function recomputeClinicalStatus(PatientTreatment $treatment, string $userId): void
    {
        $treatment->load(['teeth', 'sessions']);
        $clinical = $this->clinical($treatment);

        if (in_array($clinical, [PatientTreatmentStatus::FAILED, PatientTreatmentStatus::ON_HOLD], true)) {
            return;
        }

        if ($clinical === PatientTreatmentStatus::CANCELLED && $treatment->scope !== TreatmentScope::TOOTH) {
            return;
        }

        if ($treatment->scope === TreatmentScope::TOOTH) {
            $this->recomputeToothScopedClinicalStatus($treatment);

            return;
        }

        $hasCompletedSession = $treatment->sessions->contains(
            fn (TreatmentSession $session) => $this->sessionStatus($session) === TreatmentSessionStatus::COMPLETED
        );

        if ($clinical === PatientTreatmentStatus::PLANNED && $hasCompletedSession) {
            $treatment->clinical_status = PatientTreatmentStatus::IN_PROGRESS;
            $treatment->started_at ??= now();
            $treatment->completed_at = null;
            $treatment->save();
        }

        unset($userId);
    }

    public function userCanRevertDoneTooth(User $user): bool
    {
        return $user->hasAnyClinicRole([UserRole::OWNER, UserRole::DOCTOR]);
    }

    private function recomputeToothScopedClinicalStatus(PatientTreatment $treatment): void
    {
        $clinical = $this->clinical($treatment);
        $teeth = $treatment->teeth;

        if ($clinical === PatientTreatmentStatus::CANCELLED) {
            if (! $treatment->auto_cancelled) {
                return;
            }

            $hasNonSkipped = $teeth->contains(
                fn (PatientTreatmentTooth $t) => $t->status !== TreatmentToothStatus::SKIPPED
            );
            if (! $hasNonSkipped) {
                return;
            }

            $treatment->cancellation_reason = null;
            $treatment->cancelled_at = null;
            $treatment->auto_cancelled = false;
            if ($teeth->contains(
                fn (PatientTreatmentTooth $t) => in_array($t->status, [TreatmentToothStatus::IN_PROGRESS, TreatmentToothStatus::DONE], true)
            )) {
                $treatment->clinical_status = PatientTreatmentStatus::IN_PROGRESS;
                $treatment->started_at ??= now();
                $treatment->completed_at = null;
            } else {
                $treatment->clinical_status = PatientTreatmentStatus::PLANNED;
                $treatment->completed_at = null;
            }
            $treatment->save();
            $clinical = $this->clinical($treatment);
        }

        $anyInProgressOrDone = $teeth->contains(
            fn (PatientTreatmentTooth $t) => in_array($t->status, [TreatmentToothStatus::IN_PROGRESS, TreatmentToothStatus::DONE], true)
        );

        if ($clinical === PatientTreatmentStatus::PLANNED && $anyInProgressOrDone) {
            $treatment->clinical_status = PatientTreatmentStatus::IN_PROGRESS;
            $treatment->started_at ??= now();
            $treatment->completed_at = null;
            $treatment->save();
            $clinical = PatientTreatmentStatus::IN_PROGRESS;
        }

        $allResolved = $teeth->isNotEmpty() && $teeth->every(
            fn (PatientTreatmentTooth $t) => in_array($t->status, [TreatmentToothStatus::DONE, TreatmentToothStatus::SKIPPED], true)
        );
        $atLeastOneDone = $teeth->contains(fn (PatientTreatmentTooth $t) => $t->status === TreatmentToothStatus::DONE);

        if ($clinical === PatientTreatmentStatus::IN_PROGRESS && $allResolved && $atLeastOneDone) {
            $treatment->clinical_status = PatientTreatmentStatus::COMPLETED;
            $treatment->completed_at = now();
            $treatment->save();

            return;
        }

        if ($allResolved && ! $atLeastOneDone) {
            if ($clinical === PatientTreatmentStatus::IN_PROGRESS && $clinical->canTransitionTo(PatientTreatmentStatus::CANCELLED)) {
                $treatment->clinical_status = PatientTreatmentStatus::CANCELLED;
                $treatment->auto_cancelled = true;
                $treatment->cancellation_reason ??= 'All teeth skipped';
                $treatment->cancelled_at ??= now();
                $treatment->completed_at = null;
                $treatment->save();
            }

            return;
        }

        if ($clinical === PatientTreatmentStatus::COMPLETED) {
            $reopened = $teeth->contains(
                fn (PatientTreatmentTooth $t) => in_array($t->status, [TreatmentToothStatus::PLANNED, TreatmentToothStatus::IN_PROGRESS], true)
            );
            if ($reopened) {
                $treatment->clinical_status = PatientTreatmentStatus::IN_PROGRESS;
                $treatment->completed_at = null;
                $treatment->save();
            }
        }
    }

    private function applyUnitPriceChange(PatientTreatment $treatment, float $newUnitPrice, User $user): void
    {
        if (! Gate::forUser($user)->allows('canChangePrice')) {
            throw new AccessDeniedHttpException('You are not allowed to change treatment prices.');
        }

        if ($treatment->scope === TreatmentScope::TOOTH) {
            $treatment->load('teeth');
            $updatedAny = false;

            foreach ($treatment->teeth as $tooth) {
                if (! in_array($tooth->status, [TreatmentToothStatus::PLANNED, TreatmentToothStatus::IN_PROGRESS], true)) {
                    continue;
                }

                $oldPrice = (string) $tooth->price;
                $formatted = number_format($newUnitPrice, 2, '.', '');
                if ($oldPrice !== $formatted) {
                    $tooth->update(['price' => $formatted]);
                    $this->logToothPriceChange($treatment, (string) $tooth->tooth_number, $oldPrice, $formatted, $user);
                    $updatedAny = true;
                }
            }

            if (! $updatedAny) {
                throw ValidationException::withMessages([
                    'agreed_price' => 'No teeth are available to reprice at the new unit price.',
                ]);
            }

            $treatment->update(['agreed_price' => number_format($newUnitPrice, 2, '.', '')]);
            $this->invoiceService->syncTreatmentInvoiceItems($treatment->fresh(['teeth', 'template']));

            return;
        }

        if ($treatment->clinical_status === PatientTreatmentStatus::COMPLETED) {
            throw ValidationException::withMessages([
                'agreed_price' => 'Agreed price cannot be changed after the treatment is completed.',
            ]);
        }

        $treatment->update(['agreed_price' => number_format($newUnitPrice, 2, '.', '')]);
        $this->invoiceService->syncTreatmentInvoiceItems($treatment->fresh(['teeth', 'template']));
    }

    private function applyClinicalStatus(PatientTreatment $treatment, array $data): void
    {
        $target = $data['clinical_status'] instanceof PatientTreatmentStatus
            ? $data['clinical_status']
            : PatientTreatmentStatus::from((string) $data['clinical_status']);

        $current = $this->clinical($treatment);

        if ($current === $target) {
            if ($target === PatientTreatmentStatus::CANCELLED && empty($treatment->cancellation_reason) && empty($data['cancellation_reason'])) {
                throw ValidationException::withMessages([
                    'cancellation_reason' => 'A cancellation reason is required.',
                ]);
            }

            return;
        }

        $transitionAllowed = $current->canTransitionTo($target)
            || ($current === PatientTreatmentStatus::COMPLETED
                && $target === PatientTreatmentStatus::IN_PROGRESS
                && $treatment->scope !== TreatmentScope::TOOTH);

        if (! $transitionAllowed) {
            throw ValidationException::withMessages([
                'clinical_status' => "Cannot change clinical status from {$current->value} to {$target->value}.",
            ]);
        }

        if ($target === PatientTreatmentStatus::COMPLETED && $treatment->scope === TreatmentScope::TOOTH) {
            $treatment->load('teeth');
            $unresolved = $treatment->teeth->contains(
                fn (PatientTreatmentTooth $t) => ! in_array($t->status, [TreatmentToothStatus::DONE, TreatmentToothStatus::SKIPPED], true)
            );
            if ($unresolved) {
                throw ValidationException::withMessages([
                    'clinical_status' => 'Mark the remaining teeth first.',
                ]);
            }
        }

        if ($target === PatientTreatmentStatus::CANCELLED) {
            if (empty($data['cancellation_reason'])) {
                throw ValidationException::withMessages([
                    'cancellation_reason' => 'A cancellation reason is required.',
                ]);
            }

            $this->assertTreatmentBillingLocked($treatment);
            $treatment->cancellation_reason = $data['cancellation_reason'];
            $treatment->cancelled_at = now();
            $this->invoiceService->removeUnpaidInvoicesForTreatment($treatment);
        }

        if ($target === PatientTreatmentStatus::COMPLETED) {
            $treatment->completed_at = now();
            $treatment->started_at ??= now();
        }

        if ($target === PatientTreatmentStatus::IN_PROGRESS) {
            $treatment->started_at ??= now();
            $treatment->completed_at = null;
        }

        if ($target === PatientTreatmentStatus::PLANNED) {
            $treatment->completed_at = null;
        }

        $treatment->auto_cancelled = false;
        $treatment->clinical_status = $target;
        $treatment->save();
    }

    private function afterSessionMutation(TreatmentSession $session, string $userId): void
    {
        if ($this->sessionStatus($session) === TreatmentSessionStatus::COMPLETED) {
            $this->promotePlannedTeethOnSessionComplete($session);
        }
        $this->recomputeClinicalStatus($session->treatment, $userId);
    }

    private function promotePlannedTeethOnSessionComplete(TreatmentSession $session): void
    {
        if ($session->treatment->scope !== TreatmentScope::TOOTH) {
            return;
        }

        $session->loadMissing('treatment.teeth');
        $targetNumbers = $session->tooth_numbers;
        if ($targetNumbers === null || $targetNumbers === []) {
            return;
        }

        $teeth = $session->treatment->teeth;

        foreach ($teeth as $tooth) {
            if ($tooth->status !== TreatmentToothStatus::PLANNED) {
                continue;
            }
            if (! in_array((string) $tooth->tooth_number, $targetNumbers, true)) {
                continue;
            }
            $tooth->update(['status' => TreatmentToothStatus::IN_PROGRESS]);
        }
    }

    /**
     * @param  list<string>  $statuses
     */
    /**
     * @param  array<int, string|int|null>  $toothNumbers
     * @return list<string>
     */
    private function normalizeToothNumbers(array $toothNumbers): array
    {
        return collect($toothNumbers)
            ->filter(fn ($n) => $n !== null && $n !== '')
            ->map(fn ($n) => (string) $n)
            ->unique()
            ->values()
            ->all();
    }

    /**
     * @param  list<string>  $toothNumbers
     */
    private function assertScopeToothRules(TreatmentScope $scope, array $toothNumbers): void
    {
        if ($scope === TreatmentScope::TOOTH) {
            if ($toothNumbers === []) {
                throw ValidationException::withMessages([
                    'tooth_numbers' => 'At least one tooth is required for tooth-scoped treatments.',
                ]);
            }

            foreach ($toothNumbers as $number) {
                if (! ToothNumber::isValid($number)) {
                    throw ValidationException::withMessages([
                        'tooth_numbers' => "Invalid tooth number: {$number}.",
                    ]);
                }
            }

            return;
        }

        if ($toothNumbers !== []) {
            throw ValidationException::withMessages([
                'tooth_numbers' => 'Tooth numbers must not be sent for this treatment scope.',
            ]);
        }
    }

    /**
     * @param  list<string>  $toothNumbers
     */
    private function createTeeth(PatientTreatment $treatment, array $toothNumbers, string $unitPrice): void
    {
        foreach ($toothNumbers as $number) {
            $treatment->teeth()->create([
                'tooth_number' => $number,
                'status' => TreatmentToothStatus::PLANNED,
                'price' => $unitPrice,
            ]);
        }
    }

    /**
     * @param  list<string>  $toothNumbers
     */
    private function syncTeeth(PatientTreatment $treatment, array $toothNumbers, string $unitPrice): void
    {
        $diff = $this->diffTeeth($treatment->teeth()->get(), $toothNumbers);
        $this->assertRemovedTeethArePlanned($diff['toRemove']);
        $this->applyTeethDiff($treatment, $diff, $unitPrice);
    }

    /**
     * @param  iterable<int, PatientTreatmentTooth>  $existingTeeth
     * @param  list<string>  $toothNumbers
     * @return array{toKeep: list<PatientTreatmentTooth>, toAdd: list<string>, toRemove: list<PatientTreatmentTooth>}
     */
    private function diffTeeth(iterable $existingTeeth, array $toothNumbers): array
    {
        /** @var array<string, true> $requested */
        $requested = [];
        foreach ($toothNumbers as $number) {
            $requested[(string) $number] = true;
        }

        $toKeep = [];
        $toRemove = [];
        /** @var array<string, true> $existingNumbers */
        $existingNumbers = [];

        foreach ($existingTeeth as $tooth) {
            $number = (string) $tooth->tooth_number;
            $existingNumbers[$number] = true;
            if (isset($requested[$number])) {
                $toKeep[] = $tooth;
            } else {
                $toRemove[] = $tooth;
            }
        }

        $toAdd = [];
        foreach ($toothNumbers as $number) {
            $number = (string) $number;
            if (! isset($existingNumbers[$number])) {
                $toAdd[] = $number;
            }
        }

        return [
            'toKeep' => $toKeep,
            'toAdd' => $toAdd,
            'toRemove' => $toRemove,
        ];
    }

    /**
     * @param  list<PatientTreatmentTooth>  $toRemove
     */
    private function assertRemovedTeethArePlanned(array $toRemove): void
    {
        foreach ($toRemove as $tooth) {
            if ($tooth->status !== TreatmentToothStatus::PLANNED) {
                throw ValidationException::withMessages([
                    'tooth_numbers' => 'tooth_not_removable',
                ]);
            }
        }
    }

    /**
     * @param  array{toKeep: list<PatientTreatmentTooth>, toAdd: list<string>, toRemove: list<PatientTreatmentTooth>}  $diff
     */
    private function applyTeethDiff(PatientTreatment $treatment, array $diff, string $unitPrice): void
    {
        foreach ($diff['toRemove'] as $tooth) {
            $tooth->delete();
        }

        $this->createTeeth($treatment, $diff['toAdd'], $unitPrice);
        $treatment->unsetRelation('teeth');
    }

    /**
     * @param  list<string>|null  $toothNumbers
     * @return list<string>|null
     */
    private function validateSessionToothNumbers(PatientTreatment $treatment, ?array $toothNumbers): ?array
    {
        if ($toothNumbers === null) {
            return null;
        }

        $normalized = $this->normalizeToothNumbers($toothNumbers);
        if ($treatment->scope !== TreatmentScope::TOOTH) {
            if ($normalized !== []) {
                throw ValidationException::withMessages([
                    'tooth_numbers' => 'Session tooth numbers apply only to tooth-scoped treatments.',
                ]);
            }

            return null;
        }

        $allowed = collect($treatment->teeth()->pluck('tooth_number')->all())->map(fn ($n) => (string) $n);
        foreach ($normalized as $number) {
            if (! ToothNumber::isValid($number)) {
                throw ValidationException::withMessages([
                    'tooth_numbers' => "Invalid tooth number: {$number}.",
                ]);
            }
            if (! $allowed->contains($number)) {
                throw ValidationException::withMessages([
                    'tooth_numbers' => "Tooth {$number} is not part of this treatment.",
                ]);
            }
        }

        return $normalized;
    }

    private function logToothPriceChange(PatientTreatment $treatment, string $toothNumber, string $oldPrice, string $newPrice, User $user): void
    {
        AuditLog::query()->create([
            'tenant_id' => $treatment->tenant_id,
            'user_id' => $user->id,
            'action' => AuditAction::TREATMENT_TOOTH_PRICE_CHANGED,
            'auditable_type' => $treatment->getMorphClass(),
            'auditable_id' => $treatment->id,
            'old_values' => [
                'tooth_number' => $toothNumber,
                'price' => $oldPrice,
            ],
            'new_values' => [
                'tooth_number' => $toothNumber,
                'price' => $newPrice,
            ],
        ]);
    }

    private function assertTreatmentBillingLocked(PatientTreatment $treatment): void
    {
        $hasPaidOrPartialInvoice = InvoiceItem::query()
            ->where('patient_treatment_id', $treatment->id)
            ->whereHas('invoice', fn ($q) => $q->whereIn('status', [InvoiceStatus::PAID, InvoiceStatus::PARTIAL]))
            ->exists();

        if ($hasPaidOrPartialInvoice) {
            throw ValidationException::withMessages([
                'clinical_status' => 'Cannot cancel a treatment with a partially or fully paid invoice. Please issue a refund first.',
            ]);
        }
    }

    private function assertTreatmentCanBeDeleted(PatientTreatment $treatment): void
    {
        $treatment->load(['teeth', 'sessions']);

        if (
            $treatment->teeth->contains(fn (PatientTreatmentTooth $tooth) => $tooth->status !== TreatmentToothStatus::PLANNED)
            || ($treatment->scope !== TreatmentScope::TOOTH && $treatment->clinical_status !== PatientTreatmentStatus::PLANNED)
        ) {
            throw ValidationException::withMessages([
                'treatment' => 'treatment_not_planned',
            ]);
        }

        if ($treatment->sessions->contains(
            fn (TreatmentSession $session) => $this->sessionStatus($session) === TreatmentSessionStatus::COMPLETED
        )) {
            throw ValidationException::withMessages([
                'treatment' => 'Cannot delete a treatment with a completed session.',
            ]);
        }

        $this->assertDeletingTreatmentKeepsInvoiceSettled($treatment);
    }

    private function assertDeletingTreatmentKeepsInvoiceSettled(PatientTreatment $treatment): void
    {
        $invoiceIds = InvoiceService::lockOrder(InvoiceItem::query()
            ->where('patient_treatment_id', $treatment->id)
            ->pluck('invoice_id'));

        $stateSql = app(InvoiceItemStateSql::class);
        $factsReader = app(InvoiceItemFactsReader::class);
        $stateResolver = app(InvoiceItemStateResolver::class);

        foreach ($invoiceIds as $invoiceId) {
            /** @var Invoice|null $invoice */
            $invoice = Invoice::withTrashed()->lockForUpdate()->find($invoiceId);
            if (! $invoice instanceof Invoice) {
                continue;
            }

            if (in_array($invoice->status, [InvoiceStatus::PAID, InvoiceStatus::REFUNDED, InvoiceStatus::CANCELLED], true)) {
                throw ValidationException::withMessages([
                    'treatment' => 'Cannot delete a treatment with a paid, refunded or cancelled invoice.',
                ]);
            }

            $invoice->load(['payments', 'refunds']);
            $billableTotal = $stateSql->totalsForInvoice((string) $invoice->id)['total'];

            $treatmentItems = InvoiceItem::query()
                ->where('invoice_id', $invoice->id)
                ->where('patient_treatment_id', $treatment->id)
                ->whereNull('voided_at')
                ->get();

            foreach ($treatmentItems as $item) {
                if ($stateResolver->billable($factsReader->read($item))) {
                    $billableTotal = bcsub($billableTotal, bcmul((string) $item->price, (string) $item->quantity, 2), 2);
                }
            }

            $settled = (string) InvoiceFinancials::appliedCredits($invoice);
            if (bccomp($billableTotal, $settled, 2) === -1) {
                throw ValidationException::withMessages([
                    'treatment' => 'treatment_total_below_settled',
                ]);
            }
        }
    }

    private function clinical(PatientTreatment $treatment): PatientTreatmentStatus
    {
        return $treatment->clinical_status;
    }

    private function sessionStatus(TreatmentSession $session): TreatmentSessionStatus
    {
        return $session->status;
    }

    private function freshTreatment(PatientTreatment $treatment): PatientTreatment
    {
        return $treatment->fresh($this->detailRelations());
    }

    /**
     * @return list<string>
     */
    private function listRelations(): array
    {
        return [
            'patient',
            'template',
            'dentist',
            'plan',
            'teeth',
            'parentTreatment',
            'sessions.dentist',
            'sessions.appointment',
            'invoiceItems.invoice',
        ];
    }

    /**
     * @return list<string>
     */
    private function detailRelations(): array
    {
        return [
            'patient',
            'template',
            'dentist',
            'plan',
            'teeth',
            'parentTreatment',
            'sessions.dentist',
            'sessions.appointment',
            'invoiceItems.invoice',
        ];
    }

    /**
     * @param  Collection<int, InvoiceItem>  $items
     * @param  Collection<string, Invoice>  $invoices
     */
    private function allocatedPaidAmount($items, $invoices): float
    {
        $paid = 0.0;

        foreach ($items->groupBy('invoice_id') as $invoiceId => $invoiceItems) {
            /** @var Invoice|null $invoice */
            $invoice = $invoices->get($invoiceId);
            if (! $invoice) {
                continue;
            }

            $invoiceTotal = (float) $invoice->total_amount;
            $invoicePaid = InvoiceFinancials::appliedCredits($invoice);
            $treatmentAmount = (float) $invoiceItems->sum(fn ($item) => (float) $item->price * (int) $item->quantity);

            if ($invoiceTotal <= 0) {
                continue;
            }

            $paid += $invoicePaid * ($treatmentAmount / $invoiceTotal);
        }

        return round($paid, 2);
    }

    /**
     * @param  Collection<int, InvoiceItem>  $items
     * @param  Collection<string, Invoice>  $invoices
     */
    private function allocatedOutstanding($items, $invoices): float
    {
        $outstanding = 0.0;

        foreach ($items->groupBy('invoice_id') as $invoiceId => $invoiceItems) {
            /** @var Invoice|null $invoice */
            $invoice = $invoices->get($invoiceId);
            if (! $invoice) {
                continue;
            }

            $invoiceTotal = (float) $invoice->total_amount;
            if ($invoiceTotal <= 0) {
                continue;
            }

            $treatmentAmount = (float) $invoiceItems->sum(fn ($item) => (float) $item->price * (int) $item->quantity);
            $outstanding += InvoiceFinancials::remainingAmount($invoice) * ($treatmentAmount / $invoiceTotal);
        }

        return round(max(0, $outstanding), 2);
    }
}
