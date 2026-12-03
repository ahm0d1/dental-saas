<?php

return [
    'refunds_exceed_recorded_cash' => 'ستصبح المدفوعات المسجلة (:gross_paid) أقل من المبالغ المستردة (:refunded).',
    'invoice_has_payments' => 'لا يمكن حذف فاتورة تم تسجيل مدفوعات عليها.',
    'invoice_item_not_on_invoice' => 'هذا البند لا ينتمي إلى هذه الفاتورة.',
    'payment_not_on_invoice' => 'هذه الدفعة لا تنتمي إلى هذه الفاتورة.',
    'total_below_settled' => 'إجمالي الفاتورة سينخفض عن المدفوعات المسوّاة بالفعل. أصدر استردادًا أولاً.',
    'invoice_cancelled_locked' => 'لا يمكن تعديل فاتورة ملغاة.',
    'invoice_refunded_locked' => 'لا يمكن تعديل فاتورة مستردة بالكامل.',
    'payment_amount_required' => 'أدخل مبلغ دفع أو مبلغ خصم أكبر من صفر.',
    'deduct_reason_required' => 'سبب الخصم مطلوب عند الخصم من الفاتورة.',
    'payment_exceeds_remaining' => 'مجموع الدفعة والخصم (:applied) أكبر من المتبقي على الفاتورة (:remaining).',
    'payment_exceeds_max' => 'مجموع الدفعة والخصم بعد التعديل (:applied) أكبر من الحد المسموح (:max).',
    'paid_invoice_payment_locked' => 'لا يمكن تعديل مبلغ دفعة على فاتورة مدفوعة بالكامل. سجّل استردادًا بدلًا من ذلك.',
    'paid_invoice_payment_delete_locked' => 'لا يمكن حذف دفعة من فاتورة مدفوعة بالكامل. سجّل استردادًا بدلًا من ذلك.',
    'invoice_item_not_mutable' => 'هذا البند مكتمل أو ملغى ولا يمكن تعديله هنا. استخدم إعادة التسعير أو اتركه كما هو.',
    'refund_exceeds_method' => 'استرداد :amount عن طريق :method أكبر من المتبقي من المدفوع عن طريق :method (:max). يُرد المبلغ بنفس طريقة الدفع.',
    'refunds_exceed_method' => 'المبالغ المستردة عن طريق :method ستصبح أكبر من المدفوع عن طريق :method على هذه الفاتورة.',
    'methods' => [
        'cash' => 'كاش',
        'card' => 'بطاقة بنكية',
        'instapay' => 'إنستاباي',
        'wallet' => 'محفظة إلكترونية',
        'transfer' => 'تحويل بنكي',
        'other' => 'أخرى',
    ],
];
