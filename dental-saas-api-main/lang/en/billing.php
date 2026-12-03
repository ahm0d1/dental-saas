<?php

return [
    'refunds_exceed_recorded_cash' => 'Recorded payments (:gross_paid) would fall below refunds already issued (:refunded).',
    'total_below_settled' => 'The invoice total would fall below payments already settled. Issue a refund first.',
    'invoice_item_not_mutable' => 'This line is completed or voided and cannot be changed here. Use reprice-done or leave it as-is.',
    'invoice_has_payments' => 'Cannot cancel an invoice that has recorded payments.',
    'invoice_item_not_on_invoice' => 'Item does not belong to this invoice.',
    'payment_not_on_invoice' => 'Payment does not belong to this invoice.',
    'invoice_cancelled_locked' => 'A cancelled invoice cannot be modified.',
    'invoice_refunded_locked' => 'A refunded invoice cannot be modified.',
    'payment_amount_required' => 'Enter a payment amount or a deduct amount greater than zero.',
    'deduct_reason_required' => 'A deduct reason is required when deducting from the invoice.',
    'payment_exceeds_remaining' => 'Payment plus deduct (:applied) exceeds the remaining invoice balance (:remaining).',
    'payment_exceeds_max' => 'Updated payment plus deduct (:applied) exceeds the maximum allowed (:max).',
    'paid_invoice_payment_locked' => 'Cannot change the amount of a payment on a fully paid invoice. Record a refund instead.',
    'paid_invoice_payment_delete_locked' => 'Cannot delete a payment from a fully paid invoice. Record a refund instead.',
    'refund_exceeds_method' => 'A refund of :amount by :method is more than what is left of payments made by :method (:max). Refund the patient the way they paid.',
    'refunds_exceed_method' => 'Refunds by :method would be more than the payments made by :method on this invoice.',
    'methods' => [
        'cash' => 'cash',
        'card' => 'card',
        'instapay' => 'InstaPay',
        'wallet' => 'mobile wallet',
        'transfer' => 'bank transfer',
        'other' => 'other',
    ],
];
