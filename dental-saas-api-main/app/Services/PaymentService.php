<?php

namespace App\Services;

use App\Enums\InvoiceStatus;
use App\Models\Invoice;
use App\Models\Payment;
use App\Support\Billing\InvoiceFinancials;
use App\Treasury\BusinessDay;
use App\Treasury\CashHandovers;
use Illuminate\Database\Eloquent\ModelNotFoundException;
use Illuminate\Support\Carbon;
use Illuminate\Support\Facades\DB;
use Illuminate\Validation\ValidationException;

/**
 * Every write locks the invoice row first, so balance checks see committed payments and refunds.
 * Amounts arrive validated with at most two decimals (MoneyAmountRules::twoDecimalBase).
 */
class PaymentService
{
    public function __construct(
        private readonly InvoiceService $invoiceService,
        private readonly BusinessDay $businessDay,
        private readonly CashHandovers $handovers,
    ) {}

    public function create(Invoice $invoice, array $data, string $receivedBy): Payment
    {
        return DB::transaction(function () use ($invoice, $data, $receivedBy) {
            $lockedInvoice = $this->lockInvoice($invoice);
            InvoiceFinancials::assertMutable($lockedInvoice);

            $amount = $this->money($data['amount'] ?? 0);
            $deduct = $this->money($data['deduct_amount'] ?? 0);
            $deductReason = $data['deduct_reason'] ?? null;
            $applied = $this->assertApplicable($amount, $deduct, $deductReason);

            $remaining = $this->money($lockedInvoice->remaining_amount);
            if (bccomp($applied, $remaining, 2) === 1) {
                throw ValidationException::withMessages([
                    'amount' => __('billing.payment_exceeds_remaining', ['applied' => $applied, 'remaining' => $remaining]),
                ]);
            }

            /** @var Payment $payment */
            $payment = $lockedInvoice->payments()->create([
                'amount' => $amount,
                'deduct_amount' => $deduct,
                'deduct_reason' => $deductReason,
                // Recorded now, never backdated: the treasury day comes from business_date.
                'paid_at' => Carbon::now(),
                'method' => $data['method'],
                'notes' => $data['notes'] ?? null,
                'received_by' => $receivedBy,
            ]);

            $this->invoiceService->recalculateStatus($lockedInvoice);

            return $payment->load(['receiver', 'invoice']);
        }, 3);
    }

    public function update(Invoice $invoice, Payment $payment, array $data): Payment
    {
        return DB::transaction(function () use ($invoice, $payment, $data) {
            $lockedInvoice = $this->lockInvoice($invoice);
            InvoiceFinancials::assertMutable($lockedInvoice);
            $lockedInvoice->load(['payments', 'refunds']);
            $payment = $this->paymentOn($lockedInvoice, $payment);
            $this->businessDay->assertOpen($payment->business_date->format('Y-m-d'));

            $changesMoney = array_key_exists('amount', $data) || array_key_exists('deduct_amount', $data);

            if ($changesMoney && $lockedInvoice->status === InvoiceStatus::PAID) {
                throw ValidationException::withMessages([
                    'amount' => __('billing.paid_invoice_payment_locked'),
                ]);
            }

            $amount = $this->money($data['amount'] ?? $payment->amount);
            $deduct = $this->money($data['deduct_amount'] ?? $payment->deduct_amount);
            $deductReason = array_key_exists('deduct_reason', $data) ? $data['deduct_reason'] : $payment->deduct_reason;
            $applied = $this->assertApplicable($amount, $deduct, $deductReason);

            if ($changesMoney) {
                $this->assertEditFitsLedger($lockedInvoice, $payment, $amount, $applied);
            }

            $method = (string) ($data['method'] ?? $payment->method);
            if ($changesMoney || $method !== $payment->method) {
                InvoiceFinancials::assertRefundsFitMethods(
                    $this->paymentRows($lockedInvoice, $payment, [$method, $amount]),
                    $this->refundRows($lockedInvoice),
                    array_key_exists('method', $data) ? 'method' : 'amount',
                );
            }

            $payment->update($data);
            $this->handovers->refreshExpected($payment->business_date->format('Y-m-d'));

            $this->invoiceService->recalculateStatus($lockedInvoice);

            return $payment->load(['receiver', 'invoice']);
        }, 3);
    }

    public function delete(Invoice $invoice, Payment $payment): bool
    {
        return DB::transaction(function () use ($invoice, $payment) {
            $lockedInvoice = $this->lockInvoice($invoice);
            InvoiceFinancials::assertMutable($lockedInvoice);
            $lockedInvoice->load(['payments', 'refunds']);

            if ($lockedInvoice->status === InvoiceStatus::PAID) {
                throw ValidationException::withMessages([
                    'invoice' => __('billing.paid_invoice_payment_delete_locked'),
                ]);
            }

            $payment = $this->paymentOn($lockedInvoice, $payment);
            $this->businessDay->assertOpen($payment->business_date->format('Y-m-d'));

            $grossAfter = bcsub(InvoiceFinancials::grossPaidSum($lockedInvoice), $this->money($payment->amount), 2);
            InvoiceFinancials::assertGrossPaidSupportsRefunds($grossAfter, InvoiceFinancials::refundedSum($lockedInvoice));
            InvoiceFinancials::assertRefundsFitMethods(
                $this->paymentRows($lockedInvoice, $payment, null),
                $this->refundRows($lockedInvoice),
                'invoice',
            );

            $deleted = (bool) $payment->delete();
            $this->handovers->refreshExpected($payment->business_date->format('Y-m-d'));

            $this->invoiceService->recalculateStatus($lockedInvoice);

            return $deleted;
        }, 3);
    }

    /**
     * [method, amount] of every payment, with $changed replaced by $replacement (null drops it).
     *
     * @param  array{0: string, 1: string}|null  $replacement
     * @return list<array{0: string, 1: mixed}>
     */
    private function paymentRows(Invoice $lockedInvoice, Payment $changed, ?array $replacement): array
    {
        $rows = [];

        foreach ($lockedInvoice->payments as $payment) {
            if ($payment->id !== $changed->id) {
                $rows[] = [$payment->method, $payment->amount];
            } elseif ($replacement !== null) {
                $rows[] = $replacement;
            }
        }

        return $rows;
    }

    /**
     * @return list<array{0: string, 1: mixed}>
     */
    private function refundRows(Invoice $lockedInvoice): array
    {
        $rows = [];

        foreach ($lockedInvoice->refunds as $refund) {
            $rows[] = [$refund->method, $refund->amount];
        }

        return $rows;
    }

    private function lockInvoice(Invoice $invoice): Invoice
    {
        return Invoice::query()->lockForUpdate()->findOrFail($invoice->id);
    }

    /**
     * The payment row as loaded under the invoice lock. A payment from another invoice is a 404.
     */
    private function paymentOn(Invoice $lockedInvoice, Payment $payment): Payment
    {
        $locked = $lockedInvoice->payments->firstWhere('id', $payment->id);

        if (! $locked instanceof Payment) {
            throw (new ModelNotFoundException)->setModel(Payment::class, [$payment->id]);
        }

        return $locked;
    }

    /**
     * @return string amount + deduct
     */
    private function assertApplicable(string $amount, string $deduct, ?string $deductReason): string
    {
        $applied = bcadd($amount, $deduct, 2);

        if (bccomp($applied, '0', 2) !== 1) {
            throw ValidationException::withMessages([
                'amount' => __('billing.payment_amount_required'),
            ]);
        }

        if (bccomp($deduct, '0', 2) === 1 && blank($deductReason)) {
            throw ValidationException::withMessages([
                'deduct_reason' => __('billing.deduct_reason_required'),
            ]);
        }

        return $applied;
    }

    /**
     * The edited payment must keep gross paid above refunds and amount + deduct within the
     * headroom left by the other payments.
     */
    private function assertEditFitsLedger(Invoice $lockedInvoice, Payment $payment, string $newAmount, string $newApplied): void
    {
        $grossOther = '0.00';
        $deductOther = '0.00';

        foreach ($lockedInvoice->payments as $other) {
            if ($other->id === $payment->id) {
                continue;
            }

            $grossOther = bcadd($grossOther, $this->money($other->amount), 2);
            $deductOther = bcadd($deductOther, $this->money($other->deduct_amount), 2);
        }

        $refundedTotal = InvoiceFinancials::refundedSum($lockedInvoice);

        InvoiceFinancials::assertGrossPaidSupportsRefunds(bcadd($grossOther, $newAmount, 2), $refundedTotal);

        $maxApplied = InvoiceFinancials::maxAppliedForEditedPayment(
            $grossOther,
            $deductOther,
            $refundedTotal,
            $this->money($lockedInvoice->total_amount),
        );

        if (bccomp($newApplied, $maxApplied, 2) === 1) {
            throw ValidationException::withMessages([
                'amount' => __('billing.payment_exceeds_max', ['applied' => $newApplied, 'max' => $maxApplied]),
            ]);
        }
    }

    private function money(mixed $value): string
    {
        return bcadd((string) ($value ?? 0), '0', 2);
    }
}
