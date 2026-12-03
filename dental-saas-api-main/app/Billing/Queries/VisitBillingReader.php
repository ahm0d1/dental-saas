<?php

namespace App\Billing\Queries;

use App\Models\Appointment;
use App\Models\Invoice;
use App\Models\InvoiceItem;
use App\Support\Billing\InvoiceFinancials;

/**
 * Reads the open visit-fee bill for one appointment.
 * The line is found by invoice_items.appointment_id so it still resolves after the line moves onto another invoice.
 */
final class VisitBillingReader
{
    /**
     * @return array{
     *     invoice_id: string,
     *     total_amount: float,
     *     remaining_amount: float,
     *     paid_amount: float,
     *     status: string
     * }|null
     */
    public function forAppointment(Appointment $appointment): ?array
    {
        /** @var InvoiceItem|null $item */
        $item = InvoiceItem::query()
            ->where('appointment_id', $appointment->getKey())
            ->whereNull('voided_at')
            ->whereHas('invoice')
            ->with(['invoice.payments', 'invoice.refunds'])
            ->orderByDesc('created_at')
            ->first();

        $invoice = $item?->invoice;
        if (! $invoice instanceof Invoice) {
            return null;
        }

        return [
            'invoice_id' => (string) $invoice->id,
            'total_amount' => round((float) $invoice->total_amount, 2),
            'remaining_amount' => round(InvoiceFinancials::remainingAmount($invoice), 2),
            'paid_amount' => round(InvoiceFinancials::paidAmount($invoice), 2),
            'status' => $invoice->status->value,
        ];
    }
}
