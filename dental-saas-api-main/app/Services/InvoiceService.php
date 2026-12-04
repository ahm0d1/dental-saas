<?php

namespace App\Services;

use App\Billing\Actions\DeletePlannedItem;
use App\Billing\Actions\RecomputeInvoiceTotal;
use App\Billing\Domain\InvoiceItemState;
use App\Billing\Domain\InvoiceItemStateResolver;
use App\Billing\Queries\InvoiceItemFactsReader;
use App\Billing\Queries\InvoiceItemStateSql;
use App\Enums\FinancialStatus;
use App\Enums\InvoiceStatus;
use App\Enums\RefundType;
use App\Enums\TreatmentInvoiceSyncIntent;
use App\Exceptions\InvoiceHasPaymentsException;
use App\Http\Resources\V1\InvoiceResource;
use App\Models\Appointment;
use App\Models\Invoice;
use App\Models\InvoiceItem;
use App\Models\PatientTreatment;
use App\Models\Payment;
use App\Models\Refund;
use App\Models\TreatmentPlan;
use App\Models\TreatmentTemplate;
use App\Models\User;
use App\Support\Billing\InvoiceFinancials;
use App\Treasury\Money;
use Illuminate\Contracts\Pagination\LengthAwarePaginator;
use Illuminate\Support\Collection;
use Illuminate\Support\Facades\DB;
use Illuminate\Validation\ValidationException;

class InvoiceService
{
    private const INVOICE_RELATIONS = [
        'patient',
        'appointment',
        'creator',
        'items.patientTreatment.template',
        'items.patientTreatment.teeth',
        'items.patientTreatment.sessions.dentist',
        'payments',
        'refunds.refundedBy',
    ];

    public function list(array $filters = [], int $perPage = 15): LengthAwarePaginator
    {
        $query = Invoice::query()
            ->with(['patient', 'creator'])
            ->withBalanceSums();

        if (! empty($filters['status'])) {
            $query->byStatus($filters['status']);
        }

        if (! empty($filters['patient_id'])) {
            $query->byPatient($filters['patient_id']);
        }

        if (! empty($filters['date_from']) || ! empty($filters['date_to'])) {
            $query->dateRange($filters['date_from'] ?? null, $filters['date_to'] ?? null);
        }

        if (! empty($filters['search'])) {
            $query->search($filters['search']);
        }

        return $query->newestFirst()->paginate($perPage);
    }

    public function show(Invoice $invoice): Invoice
    {
        return $invoice->load(array_merge(self::INVOICE_RELATIONS, ['payments.receiver']));
    }

    public function createVisitFeeInvoiceAtCheckIn(Appointment $appointment, User $actor): void
    {
        if ($appointment->service_id === null || $appointment->service_id === '') {
            return;
        }

        if (bccomp(bcadd((string) ($appointment->fee ?? 0), '0', 2), '0', 2) <= 0) {
            return;
        }

        $appointment->loadMissing('service');
        if (! $appointment->service instanceof TreatmentTemplate) {
            return;
        }

        if (! $appointment->service->category->isVisit()) {
            return;
        }

        DB::transaction(function () use ($appointment, $actor) {
            // Serializes check-ins of the same appointment, so only one of them adds the visit line.
            Appointment::query()->whereKey($appointment->id)->lockForUpdate()->first();

            // Same predicate as invoice_items_one_active_appointment_uidx: a voided visit line still holds the slot.
            if (InvoiceItem::query()->where('appointment_id', $appointment->id)->exists()) {
                return;
            }

            $service = $appointment->service;
            $description = $service->name_en ?: $service->name_ar ?: 'Visit';
            $fee = bcadd((string) $appointment->fee, '0', 2);

            $invoice = Invoice::create([
                'patient_id' => $appointment->patient_id,
                'appointment_id' => $appointment->id,
                'treatment_plan_id' => null,
                'created_by' => $actor->id,
                'total_amount' => $fee,
                'status' => InvoiceStatus::UNPAID,
            ]);

            $invoice->items()->create([
                'appointment_id' => $appointment->id,
                'description' => $description,
                'price' => $fee,
                'quantity' => 1,
            ]);

            app(RecomputeInvoiceTotal::class)->handle($invoice);
        });
    }

    public function removeVisitFeeInvoiceWhenAppointmentCancelled(Appointment $appointment, User $actor): void
    {
        DB::transaction(function () use ($appointment, $actor) {
            // Invoice first, then the line (the order every billing write uses).
            $invoiceId = InvoiceItem::query()
                ->where('appointment_id', $appointment->id)
                ->whereNull('voided_at')
                ->value('invoice_id');

            if ($invoiceId === null) {
                return;
            }

            /** @var Invoice|null $invoice */
            $invoice = Invoice::query()->lockForUpdate()->find($invoiceId);
            if ($invoice === null) {
                return;
            }

            /** @var InvoiceItem|null $item */
            $item = InvoiceItem::query()
                ->where('appointment_id', $appointment->id)
                ->where('invoice_id', $invoice->id)
                ->whereNull('voided_at')
                ->lockForUpdate()
                ->first();

            if ($item === null) {
                return;
            }

            if ($invoice->payments()->exists()) {
                return;
            }

            $state = app(InvoiceItemStateResolver::class)->resolve(
                app(InvoiceItemFactsReader::class)->read($item)
            );

            if ($state === InvoiceItemState::DONE) {
                return;
            }

            app(DeletePlannedItem::class)->handle($invoice, $item, $actor);

            $invoice->refresh();

            if ($invoice->items()->exists() || $invoice->payments()->exists()) {
                return;
            }

            $invoice->update(['status' => InvoiceStatus::CANCELLED->value]);
            $invoice->delete();
        });
    }

    public function createInitialInvoiceForTreatment(
        PatientTreatment $treatment,
        string $userId,
        ?string $contextAppointmentId = null,
    ): ?Invoice {
        return DB::transaction(function () use ($treatment, $userId, $contextAppointmentId) {
            $treatment = PatientTreatment::query()
                ->whereKey($treatment->id)
                ->lockForUpdate()
                ->first();

            if (! $treatment instanceof PatientTreatment) {
                return null;
            }

            $treatment->load(['template', 'patient']);

            $alreadyExists = InvoiceItem::query()
                ->where('patient_treatment_id', $treatment->id)
                ->whereNull('patient_treatment_tooth_id')
                ->whereNull('appointment_id')
                ->whereNull('deleted_at')
                ->whereNull('voided_at')
                ->exists();

            if ($alreadyExists) {
                return null;
            }

            $price = $treatment->total_price;
            $label = $this->treatmentInvoiceDescription($treatment);
            $planId = $treatment->treatment_plan_id;

            $invoice = null;
            if ($planId !== null) {
                // Serializes treatments added to the same plan, so only one of them creates the plan invoice.
                TreatmentPlan::query()->whereKey($planId)->lockForUpdate()->first();

                // Refunded and cancelled plan invoices are closed: new work goes on a new invoice.
                $invoice = Invoice::query()
                    ->where('treatment_plan_id', $planId)
                    ->whereNotIn('status', [InvoiceStatus::REFUNDED, InvoiceStatus::CANCELLED])
                    ->lockForUpdate()
                    ->first();

                if ($invoice !== null && (string) $invoice->patient_id !== (string) $treatment->patient_id) {
                    throw ValidationException::withMessages([
                        'treatment_plan_id' => 'The treatment plan does not belong to this patient.',
                    ]);
                }
            }

            if ($invoice === null) {
                $invoice = Invoice::create([
                    'patient_id' => $treatment->patient_id,
                    'appointment_id' => null,
                    'treatment_plan_id' => $planId,
                    'created_by' => $userId,
                    'total_amount' => $price,
                    'status' => InvoiceStatus::UNPAID,
                ]);
            }

            $invoice->items()->create([
                'patient_treatment_id' => $treatment->id,
                'description' => $label,
                'price' => $price,
                'quantity' => 1,
            ]);

            app(RecomputeInvoiceTotal::class)->handle($invoice);

            if ($planId !== null) {
                $appointmentId = $this->resolvePlanSourceAppointmentId($treatment, $contextAppointmentId);
                if ($appointmentId !== null) {
                    $this->mergeVisitFeeLineIntoPlanInvoice($invoice, $appointmentId);
                }
            }

            $this->recomputeFinancialStatus($treatment);

            return $invoice->load(self::INVOICE_RELATIONS);
        });
    }

    public function syncTreatmentInvoiceItems(
        PatientTreatment $treatment,
        TreatmentInvoiceSyncIntent $intent = TreatmentInvoiceSyncIntent::PricingChange,
    ): void {
        DB::transaction(function () use ($treatment, $intent) {
            $treatment->loadMissing(['template', 'teeth']);

            $invoiceIds = self::lockOrder(InvoiceItem::query()
                ->where('patient_treatment_id', $treatment->id)
                ->whereNull('voided_at')
                ->distinct()
                ->pluck('invoice_id'));

            if ($invoiceIds === []) {
                return;
            }

            $newPrice = number_format((float) $treatment->total_price, 2, '.', '');

            foreach ($invoiceIds as $invoiceId) {
                /** @var Invoice|null $invoice */
                $invoice = Invoice::query()->lockForUpdate()->find($invoiceId);
                if (! $invoice) {
                    continue;
                }

                // Read the lines after the lock. Voided lines are history and keep their price.
                $invoiceItems = $invoice->items()
                    ->where('patient_treatment_id', $treatment->id)
                    ->whereNull('voided_at')
                    ->get();

                if (! $this->treatmentInvoiceSyncWouldChange($invoiceItems, $newPrice)) {
                    continue;
                }

                if (
                    $invoice->status === InvoiceStatus::PAID
                    && bccomp((string) $invoice->total_amount, '0', 2) === 1
                ) {
                    throw ValidationException::withMessages([
                        'invoice' => match ($intent) {
                            TreatmentInvoiceSyncIntent::BillableReduction => 'paid_skip_requires_refund',
                            TreatmentInvoiceSyncIntent::PricingChange => 'paid_invoice_pricing_locked',
                        },
                    ]);
                }

                if (! in_array($invoice->status, [InvoiceStatus::UNPAID, InvoiceStatus::PARTIAL], true)) {
                    continue;
                }

                foreach ($invoiceItems as $item) {
                    $item->update([
                        'price' => $newPrice,
                        'quantity' => 1,
                    ]);
                }

                $billableTotal = app(InvoiceItemStateSql::class)->totalsForInvoice((string) $invoice->id)['total'];
                $totalPayments = InvoiceFinancials::appliedCredits($invoice);

                if (bccomp($billableTotal, (string) $totalPayments, 2) === -1) {
                    throw ValidationException::withMessages([
                        'invoice' => 'Updated treatment total would be less than payments already applied to this invoice.',
                    ]);
                }

                app(RecomputeInvoiceTotal::class)->handle($invoice);
            }

            $this->recomputeFinancialStatus($treatment);
        });
    }

    /**
     * A clinical change can make a treatment's line stop counting (cancelled, or every tooth
     * skipped) or count again (the treatment revived). Unpaid and partial invoices are repriced by
     * syncTreatmentInvoiceItems and removeUnpaidInvoicesForTreatment, and a paid invoice refuses
     * the change until it is refunded. A refunded invoice keeps its line and was skipped by both,
     * so its total kept the old amount. This recomputes every such invoice whose stored total no
     * longer matches its billable lines. Paid invoices are left to the refund guard. Run it after
     * those writers, with the treatment's invoices locked first (lockOrder).
     */
    public function reconcileTreatmentInvoiceTotals(PatientTreatment $treatment): void
    {
        $invoiceIds = self::lockOrder(InvoiceItem::query()
            ->where('patient_treatment_id', $treatment->id)
            ->whereNull('voided_at')
            ->pluck('invoice_id'));

        foreach ($invoiceIds as $invoiceId) {
            /** @var Invoice|null $invoice */
            $invoice = Invoice::query()->lockForUpdate()->find($invoiceId);

            if (! $invoice instanceof Invoice
                || in_array($invoice->status, [InvoiceStatus::CANCELLED, InvoiceStatus::PAID], true)) {
                continue;
            }

            $billable = app(InvoiceItemStateSql::class)->totalsForInvoice((string) $invoice->id)['total'];

            if (bccomp($billable, (string) $invoice->total_amount, 2) !== 0) {
                app(RecomputeInvoiceTotal::class)->handle($invoice);
            }
        }
    }

    /**
     * True when this sync would rewrite an active line's price or quantity.
     * The writer keeps the existing lines: it does not insert or delete them.
     * Adding or removing a tooth changes total_price, so that line's price differs.
     *
     * @param  Collection<int, InvoiceItem>  $items  active (not voided) lines
     */
    private function treatmentInvoiceSyncWouldChange(Collection $items, string $newPrice): bool
    {
        foreach ($items as $item) {
            if (bccomp((string) $item->price, $newPrice, 2) !== 0 || (int) $item->quantity !== 1) {
                return true;
            }
        }

        return false;
    }

    public function delete(Invoice $invoice): bool
    {
        return DB::transaction(function () use ($invoice) {
            $lockedInvoice = Invoice::lockForUpdate()->find($invoice->id);
            InvoiceFinancials::assertMutable($lockedInvoice);
            $treatmentIds = $lockedInvoice->items()->pluck('patient_treatment_id')->filter()->unique();

            if ($lockedInvoice->payments()->exists()) {
                throw new InvoiceHasPaymentsException(
                    __('billing.invoice_has_payments')
                );
            }

            if ($lockedInvoice->items()->whereNull('deleted_at')->whereNull('voided_at')->exists()) {
                throw ValidationException::withMessages([
                    'invoice' => 'invoice_has_active_items',
                ]);
            }

            $lockedInvoice->update(['status' => InvoiceStatus::CANCELLED->value]);

            $deleted = (bool) $lockedInvoice->delete();

            foreach ($treatmentIds as $treatmentId) {
                $treatment = PatientTreatment::query()->find($treatmentId);
                if ($treatment) {
                    $this->recomputeFinancialStatus($treatment);
                }
            }

            return $deleted;
        }, 3);
    }

    public function removeUnpaidInvoicesForTreatment(PatientTreatment $treatment): void
    {
        $invoiceIds = self::lockOrder(InvoiceItem::query()
            ->where('patient_treatment_id', $treatment->id)
            ->pluck('invoice_id'));

        foreach ($invoiceIds as $invoiceId) {
            /** @var Invoice|null $invoice */
            $invoice = Invoice::query()->lockForUpdate()->find($invoiceId);

            if (
                ! $invoice
                || ! in_array($invoice->status, [InvoiceStatus::UNPAID, InvoiceStatus::PARTIAL], true)
            ) {
                continue;
            }

            $invoice->items()
                ->where('patient_treatment_id', $treatment->id)
                ->whereNull('voided_at')
                ->delete();

            $hasActiveItems = $invoice->items()->whereNull('voided_at')->exists();

            if (! $hasActiveItems && ! $invoice->payments()->exists()) {
                $invoice->update(['status' => InvoiceStatus::CANCELLED]);
                $invoice->delete();

                continue;
            }

            app(RecomputeInvoiceTotal::class)->handle($invoice);
        }

        $this->recomputeFinancialStatus($treatment);
    }

    /**
     * @return array{
     *     deleted: list<string>,
     *     skipped: list<array{patient_treatment_id: string, code: string}>,
     *     invoice: InvoiceResource|null,
     *     refund_due: string|null
     * }
     */
    public function deletePlannedTreatments(Invoice $invoice): array
    {
        return DB::transaction(function () use ($invoice) {
            // Deleting a treatment also touches its other invoices: lock all of
            // them, with this one, in lockOrder before any treatment row.
            $plannedTreatmentIds = InvoiceItem::query()
                ->where('invoice_id', $invoice->id)
                ->whereNotNull('patient_treatment_id')
                ->pluck('patient_treatment_id');
            $relatedInvoiceIds = InvoiceItem::withTrashed()
                ->whereIn('patient_treatment_id', $plannedTreatmentIds)
                ->pluck('invoice_id')
                ->push($invoice->id);
            foreach (self::lockOrder($relatedInvoiceIds) as $invoiceId) {
                Invoice::withTrashed()->whereKey($invoiceId)->lockForUpdate()->first();
            }

            /** @var Invoice $locked */
            $locked = Invoice::query()->lockForUpdate()->findOrFail($invoice->id);

            $treatmentIds = $locked->items()
                ->whereNull('voided_at')
                ->whereNotNull('patient_treatment_id')
                ->pluck('patient_treatment_id')
                ->unique()
                ->values();

            $deleted = [];
            $skipped = [];

            foreach ($treatmentIds as $treatmentId) {
                $treatmentId = (string) $treatmentId;
                $treatment = PatientTreatment::query()->find($treatmentId);

                if (! $treatment instanceof PatientTreatment) {
                    $skipped[] = [
                        'patient_treatment_id' => $treatmentId,
                        'code' => 'treatment_not_found',
                    ];

                    continue;
                }

                try {
                    DB::transaction(function () use ($treatment): void {
                        app(PatientTreatmentService::class)->delete($treatment);
                    });
                    $deleted[] = $treatmentId;
                } catch (ValidationException $exception) {
                    $code = collect($exception->errors())->flatten()->first();
                    $skipped[] = [
                        'patient_treatment_id' => $treatmentId,
                        'code' => is_string($code) && $code !== '' ? $code : 'treatment_not_deletable',
                    ];
                }
            }

            $remaining = Invoice::withTrashed()->find($locked->id);
            if (! $remaining instanceof Invoice || $remaining->trashed()) {
                return [
                    'deleted' => $deleted,
                    'skipped' => $skipped,
                    'invoice' => null,
                    'refund_due' => null,
                ];
            }

            $hasActiveItems = $remaining->items()->whereNull('voided_at')->exists();
            $hasPayments = $remaining->payments()->exists();

            if (! $hasActiveItems && ! $hasPayments) {
                $this->delete($remaining);

                return [
                    'deleted' => $deleted,
                    'skipped' => $skipped,
                    'invoice' => null,
                    'refund_due' => null,
                ];
            }

            $fresh = $this->show($remaining);

            return [
                'deleted' => $deleted,
                'skipped' => $skipped,
                'invoice' => new InvoiceResource($fresh),
                'refund_due' => bcadd((string) InvoiceFinancials::refundDue($fresh), '0', 2),
            ];
        }, 3);
    }

    /**
     * Invoice ids in one fixed order. Code that locks several invoices locks them
     * in this order, so two such requests cannot wait on each other in a cycle.
     *
     * @param  iterable<mixed>  $ids
     * @return list<string>
     */
    public static function lockOrder(iterable $ids): array
    {
        $ids = array_values(array_unique(array_map('strval', collect($ids)->filter()->all())));
        sort($ids, SORT_STRING);

        return $ids;
    }

    public function recalculateStatus(Invoice $invoice): void
    {
        $invoice->load(['payments', 'refunds']);

        if (InvoiceFinancials::isClosed($invoice)) {
            return;
        }

        if ($invoice->refunds->contains(fn ($refund) => $refund->type === RefundType::FULL)) {
            if ($invoice->status !== InvoiceStatus::REFUNDED) {
                $invoice->update(['status' => InvoiceStatus::REFUNDED]);
            }

            $this->recomputeFinancialStatusesForInvoice($invoice);

            return;
        }

        $status = InvoiceFinancials::deriveOpenStatus($invoice);

        if ($invoice->status !== $status) {
            $invoice->update(['status' => $status]);
        }

        $this->recomputeFinancialStatusesForInvoice($invoice);
    }

    public function recomputeFinancialStatusesForInvoice(Invoice $invoice): void
    {
        $treatmentIds = $invoice->items()->pluck('patient_treatment_id')->filter()->unique();

        foreach ($treatmentIds as $treatmentId) {
            $treatment = PatientTreatment::query()->find($treatmentId);
            if ($treatment) {
                $this->recomputeFinancialStatus($treatment);
            }
        }
    }

    public function recomputeFinancialStatus(PatientTreatment $treatment): void
    {
        $items = InvoiceItem::query()
            ->where('patient_treatment_id', $treatment->id)
            ->whereNull('voided_at')
            ->with('invoice.payments')
            ->get();

        if ($items->isEmpty()) {
            if ($treatment->financial_status !== FinancialStatus::UNPAID) {
                $treatment->update(['financial_status' => FinancialStatus::UNPAID]);
            }

            return;
        }

        $totalBilled = (float) $items->sum(fn ($item) => (float) $item->price * (int) $item->quantity);
        $paid = 0.0;

        foreach ($items->groupBy('invoice_id') as $invoiceItems) {
            $invoice = $invoiceItems->first()?->invoice;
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

        $status = match (true) {
            $paid + 0.009 >= $totalBilled && $totalBilled > 0 => FinancialStatus::PAID,
            $paid > 0 => FinancialStatus::PARTIAL,
            default => FinancialStatus::UNPAID,
        };

        if ($treatment->financial_status !== $status) {
            $treatment->update(['financial_status' => $status]);
        }
    }

    public function getPatientSummary(string $patientId): array
    {
        $invoices = Invoice::where('patient_id', $patientId)->with(['payments', 'refunds'])->get();
        $invoiceIds = $invoices->pluck('id');

        $billableInvoices = $invoices->reject(
            fn (Invoice $invoice) => in_array($invoice->status, [InvoiceStatus::REFUNDED, InvoiceStatus::CANCELLED], true)
        );
        // Two-decimal strings (bcmath) until the response, like the rest of the
        // ledger: float sums showed values such as 0.19999999999999998.
        $totalBilled = Money::sum($billableInvoices->pluck('total_amount'));
        $totalPaid = Money::of(Payment::whereIn('invoice_id', $invoiceIds)->sum('amount'));
        $totalRefunded = Money::of(Refund::whereIn('invoice_id', $invoiceIds)->sum('amount'));
        $totalCollected = bcsub($totalPaid, $totalRefunded, 2);
        $totalRemaining = Money::sum($billableInvoices->map(
            fn (Invoice $invoice) => number_format(InvoiceFinancials::remainingAmount($invoice), 2, '.', '')
        ));

        return [
            'patient_id' => $patientId,
            'total_invoices_count' => $invoices->count(),
            'total_billed' => (float) $totalBilled,
            'total_paid' => (float) $totalPaid,
            'total_collected' => (float) (bccomp($totalCollected, '0', 2) === 1 ? $totalCollected : '0.00'),
            'total_refunded' => (float) $totalRefunded,
            'total_remaining' => (float) (bccomp($totalRemaining, '0', 2) === 1 ? $totalRemaining : '0.00'),
        ];
    }

    private function treatmentInvoiceDescription(PatientTreatment $treatment): string
    {
        $name = $treatment->template?->name_en ?: $treatment->template?->name_ar ?: 'Patient treatment';
        $teeth = $treatment->toothNumbers();

        if ($teeth === []) {
            return $name;
        }

        return $name.' ('.implode(', ', $teeth).')';
    }

    private function resolvePlanSourceAppointmentId(
        PatientTreatment $treatment,
        ?string $contextAppointmentId,
    ): ?string {
        if ($contextAppointmentId !== null && $contextAppointmentId !== '') {
            return $contextAppointmentId;
        }

        if ($treatment->treatment_plan_id === null) {
            return null;
        }

        $appointmentId = Appointment::query()
            ->where('patient_id', $treatment->patient_id)
            ->where('treatment_plan_id', $treatment->treatment_plan_id)
            ->value('id');

        return $appointmentId !== null ? (string) $appointmentId : null;
    }

    private function mergeVisitFeeLineIntoPlanInvoice(Invoice $planInvoice, string $appointmentId): void
    {
        $visitInvoiceId = InvoiceItem::query()
            ->where('appointment_id', $appointmentId)
            ->whereNull('voided_at')
            ->value('invoice_id');

        if ($visitInvoiceId === null || (string) $visitInvoiceId === (string) $planInvoice->id) {
            return;
        }

        // Invoice first, then the line (the order every billing write uses).
        /** @var Invoice|null $visitInvoice */
        $visitInvoice = Invoice::query()->lockForUpdate()->find($visitInvoiceId);
        if ($visitInvoice === null) {
            return;
        }

        /** @var InvoiceItem|null $visitItem */
        $visitItem = InvoiceItem::query()
            ->where('appointment_id', $appointmentId)
            ->where('invoice_id', $visitInvoice->id)
            ->whereNull('voided_at')
            ->lockForUpdate()
            ->first();

        if ($visitItem === null) {
            return;
        }

        if ($visitInvoice->payments()->exists()) {
            return;
        }

        $visitItem->update(['invoice_id' => $planInvoice->id]);

        app(RecomputeInvoiceTotal::class)->handle($planInvoice->fresh());
        app(RecomputeInvoiceTotal::class)->handle($visitInvoice->fresh());

        $visitInvoice->refresh();

        if ($visitInvoice->items()->exists() || $visitInvoice->payments()->exists()) {
            return;
        }

        $visitInvoice->update(['status' => InvoiceStatus::CANCELLED->value]);
        $visitInvoice->delete();
    }
}
