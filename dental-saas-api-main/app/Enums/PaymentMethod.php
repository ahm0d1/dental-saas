<?php

namespace App\Enums;

/**
 * How money moved. Only CASH changes the cash drawer.
 * TRANSFER is a bank transfer. OTHER is kept for rows recorded before the method list was fixed:
 * new payments and expenses cannot use it (a refund can, only back to an "other" payment).
 */
enum PaymentMethod: string
{
    case CASH = 'cash';
    case CARD = 'card';
    case INSTAPAY = 'instapay';
    case WALLET = 'wallet';
    case TRANSFER = 'transfer';
    case OTHER = 'other';
}
