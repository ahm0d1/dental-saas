<?php

namespace App\Services;

use App\Enums\InvoiceStatus;
use App\Enums\RefundReasonCode;
use App\Enums\RefundType;
use App\Models\Invoice;
use App\Models\InvoiceItem;
use App\Models\Payment;
use App\Models\Refund;
use App\Models\User;
use App\Support\Billing\InvoiceFinancials;
use App\Treasury\Money;
use Illuminate\Contracts\Pagination\LengthAwarePaginator;
use Illuminate\Support\Facades\DB;
use Illuminate\Validation\ValidationException;

class RefundService
{
    private const REFUND_RELATIONS = [
        'refundedBy',
        'invoice.patient',
        'invoice.creator',
        'invoice.items.patientTreatment.template',
        'invoice.payments',
        'invoice.refunds',
    ];

    public function __construct(private readonly InvoiceService $invoiceService) {}

    public function list(array $filters = [], int $perPage = 15): LengthAwarePaginator
    {
        $query = Refund::query()
            ->with([
                'refundedBy',
                'invoice.patient',
                'invoice.items.patientTreatment.template',
            ]);

        $this->applyFilters($query, $filters);

        return $query
            ->orderByDesc('refunded_at')
            ->orderByDesc('id')
            ->paginate($perPage);
    }

    /**
     * @return array{total_amount: float, total_count: int, performers: list<array{id: string, name: string}>}
     */
    public function summary(array $filters = []): array
    {
        // Aggregates in SQL: the page above already loads the rows it shows.
        $query = Refund::query();
        $this->applyFilters($query, $filters);

        $totals = $query->toBase()
            ->selectRaw('count(*) as total_count, coalesce(sum(amount), 0) as total_amount')
            ->first();

        // Everyone who refunded under the other filters, for the "refunded by" picker.
        $performerFilters = $filters;
        unset($performerFilters['refunded_by']);
        $performerQuery = Refund::query()->whereNotNull('refunded_by');
        $this->applyFilters($performerQuery, $performerFilters);

        $performers = User::query()
            ->whereIn('id', $performerQuery->select('refunded_by'))
            ->orderBy('name')
            ->get(['id', 'name'])
            ->map(fn (User $user) => [
                'id' => $user->id,
                'name' => $user->name,
            ])
            ->values()
            ->all();

        return [
            'total_amount' => (float) Money::of((string) ($totals->total_amount ?? '0')),
            'total_count' => (int) ($totals->total_count ?? 0),
            'performers' => $performers,
        ];
    }

    public function show(Refund $refund): Refund
    {
        return $refund->load(self::REFUND_RELATIONS);
    }

    public function create(Invoice $invoice, array $data, string $userId): Refund
    {
        return DB::transaction(function () use ($invoice, $data, $userId) {
            /** @var Invoice $lockedInvoice */
            $lockedInvoice = Invoice::query()->lockForUpdate()->findOrFail($invoice->id);
            $lockedInvoice->load(['payments', 'refunds']);

            if ($lockedInvoice->status === InvoiceStatus::CANCELLED) {
                throw ValidationException::withMessages([
                    'invoice' => 'A cancelled invoice cannot be refunded.',
                ]);
            }

            if ($lockedInvoice->status === InvoiceStatus::REFUNDED) {
                throw ValidationException::withMessages([
                    'invoice' => __('billing.invoice_refunded_locked'),
                ]);
            }

            $netPaid = bcadd((string) InvoiceFinancials::netPaid($lockedInvoice), '0', 2);

            if (bccomp($netPaid, '0', 2) !== 1) {
                throw ValidationException::withMessages([
                    'invoice' => 'A refund can only be issued for an invoice that has recorded payments.',
                ]);
            }

            $requestedType = isset($data['type'])
                ? RefundType::tryFrom((string) $data['type'])
                : null;

            if ($requestedType === RefundType::FULL) {
                $amount = $netPaid;
            } else {
                $amount = bcadd((string) ($data['amount'] ?? '0'), '0', 2);
            }

            if (bccomp($amount, '0', 2) !== 1) {
                throw ValidationException::withMessages([
                    'amount' => 'The refund amount must be greater than zero.',
                ]);
            }

            if (bccomp($amount, $netPaid, 2) === 1) {
                throw ValidationException::withMessages([
                    'amount' => "The refund amount ({$amount}) cannot exceed net paid ({$netPaid}).",
                ]);
            }

            $type = $requestedType === RefundType::FULL
                ? RefundType::FULL
                : RefundType::PARTIAL;

            $invoiceItemId = $data['invoice_item_id'] ?? null;
            if ($invoiceItemId !== null) {
                /** @var InvoiceItem|null $item */
                $item = InvoiceItem::query()
                    ->where('invoice_id', $lockedInvoice->id)
                    ->whereNull('deleted_at')
                    ->find($invoiceItemId);

                if (! $item) {
                    throw ValidationException::withMessages([
                        'invoice_item_id' => 'The selected invoice item is invalid for this invoice.',
                    ]);
                }

                $itemRemaining = bcsub($item->subtotal, bcadd((string) $item->refundedAmount(), '0', 2), 2);

                if (bccomp($amount, $itemRemaining, 2) === 1) {
                    throw ValidationException::withMessages([
                        'amount' => "The refund amount ({$amount}) cannot exceed the remaining refundable amount for this item ({$itemRemaining}).",
                    ]);
                }
            }

            $reasonCode = $data['reason_code'] instanceof RefundReasonCode
                ? $data['reason_code']
                : RefundReasonCode::from((string) $data['reason_code']);

            $reasonNote = null;
            if ($reasonCode->requiresNote()) {
                $reasonNote = trim((string) ($data['reason_note'] ?? ''));
                if ($reasonNote === '') {
                    throw ValidationException::withMessages([
                        'reason_note' => 'A note is required when the refund reason is Other.',
                    ]);
                }
                if (mb_strlen($reasonNote) > RefundReasonCode::NOTE_MAX_LENGTH) {
                    throw ValidationException::withMessages([
                        'reason_note' => 'The refund note may not be greater than '.RefundReasonCode::NOTE_MAX_LENGTH.' characters.',
                    ]);
                }
            }

            $method = $data['method'] ?? InvoiceFinancials::defaultRefundMethod($lockedInvoice);
            $this->assertMethodHasRoom($lockedInvoice, (string) $method, $amount);

            /** @var Refund $refund */
            $refund = $lockedInvoice->refunds()->create([
                'amount' => $amount,
                'type' => $type,
                'invoice_item_id' => $invoiceItemId,
                'reason_code' => $reasonCode,
                'reason_note' => $reasonNote,
                'method' => $method,
                'refunded_by' => $userId,
                'refunded_at' => now(),
            ]);

            $this->invoiceService->recalculateStatus($lockedInvoice->fresh(['payments', 'refunds']));

            return $refund->load(self::REFUND_RELATIONS);
        }, 3);
    }

    /**
     * A refund goes back by a method the patient paid with, up to what that method has left.
     */
    private function assertMethodHasRoom(Invoice $lockedInvoice, string $method, string $amount): void
    {
        $left = InvoiceFinancials::refundableByMethod(
            $lockedInvoice->payments->map(fn (Payment $payment): array => [$payment->method, $payment->amount]),
            $lockedInvoice->refunds->map(fn (Refund $refund): array => [$refund->method, $refund->amount]),
        )[$method] ?? '0.00';

        if (bccomp($amount, $left, 2) === 1) {
            throw ValidationException::withMessages([
                'method' => __('billing.refund_exceeds_method', [
                    'amount' => $amount,
                    'method' => InvoiceFinancials::methodLabel($method),
                    'max' => bccomp($left, '0', 2) === 1 ? $left : '0.00',
                ]),
            ]);
        }
    }

    private function applyFilters(object $query, array $filters): void
    {
        if (! empty($filters['date_from']) || ! empty($filters['date_to'])) {
            $query->dateRange($filters['date_from'] ?? null, $filters['date_to'] ?? null);
        }

        if (! empty($filters['refunded_by'])) {
            $query->where('refunded_by', $filters['refunded_by']);
        }

        if (! empty($filters['method'])) {
            $query->where('method', $filters['method']);
        }

        if (! empty($filters['reason_code'])) {
            $query->where('reason_code', $filters['reason_code']);
        }

        if (! empty($filters['search'])) {
            $query->search($filters['search']);
        }

        if (! empty($filters['patient_id'])) {
            $query->whereHas('invoice', function ($invoiceQuery) use ($filters) {
                $invoiceQuery->where('patient_id', $filters['patient_id']);
            });
        }
    }
}
