<?php

namespace App\Enums;

enum TreatmentInvoiceSyncIntent: string
{
    case PricingChange = 'pricing_change';
    case BillableReduction = 'billable_reduction';
}
