<?php

namespace App\Support\Roles;

/**
 * Read-only description of the clinic permission matrix.
 *
 * Enforcement lives in route middleware and policies. This catalog is for
 * inspection in the platform admin panel and cannot grant or revoke access.
 */
class ClinicPermissionCatalog
{
    /**
     * @return array<string, string>
     */
    public static function labels(): array
    {
        return [
            'patient:view' => 'View patients',
            'patient:create' => 'Create patients',
            'patient:edit' => 'Edit patients',
            'patient:delete' => 'Delete patients',
            'patient:viewMedicalHistory' => 'View medical history',
            'appointment:view' => 'View appointments',
            'appointment:create' => 'Create appointments',
            'appointment:edit' => 'Edit appointments',
            'appointment:delete' => 'Delete appointments',
            'waitlist:view' => 'View waitlist',
            'waitlist:manage' => 'Manage waitlist',
            'toothRecord:view' => 'View tooth records',
            'toothRecord:create' => 'Create tooth records',
            'treatment:view' => 'View treatments',
            'treatment:create' => 'Create treatments',
            'treatment:edit' => 'Edit treatments',
            'treatment:delete' => 'Delete treatments',
            'treatment:toggleActive' => 'Activate or deactivate treatments',
            'treatment:change_price' => 'Change treatment and manual invoice line prices',
            'invoice:view' => 'View invoices',
            'invoice:edit' => 'Edit invoices',
            'invoice:delete' => 'Delete invoices',
            'invoice:refund' => 'Refund invoices',
            'invoiceItem:void' => 'Void completed invoice lines',
            'invoiceItem:repriceDone' => 'Reprice completed invoice lines',
            'payment:view' => 'View payments',
            'payment:create' => 'Record payments',
            'payment:edit' => 'Edit payments',
            'payment:delete' => 'Delete payments',
            'payment:deduct' => 'Give a deduction when recording a payment',
            'expense:view' => 'View expenses',
            'expense:create' => 'Create expenses',
            'treasury:view' => 'View the current treasury day',
            'treasury:close' => 'Close the treasury day and record the cash count',
            'treasury:history' => 'View past treasury days and monthly totals',
            'treasury:reopen' => 'Reopen the last closed treasury day',
            'treasury:review' => 'Review cash count and hand-over differences',
            'cashMovement:create' => 'Record cash drawer movements',
            'cashMovement:withdraw' => 'Record cash taken out of the drawer (owner withdrawal, bank deposit, other cash out)',
            'inventory:view' => 'View inventory',
            'inventory:create' => 'Create inventory items',
            'inventory:edit' => 'Edit inventory items',
            'inventory:delete' => 'Delete inventory items',
            'inventory:restore' => 'Restore inventory items',
            'inventory:transact' => 'Record stock movements',
            'inventory:alerts' => 'View inventory alerts on dashboard',
            'staff:view' => 'View staff',
            'staff:create' => 'Create staff',
            'staff:edit' => 'Edit staff',
            'staff:toggleActive' => 'Activate or deactivate staff',
            'dashboard:financials' => 'View dashboard financials',
            'reports:view' => 'View reports',
            'auditLog:view' => 'View clinic audit logs',
            'clinic:branding' => 'Update clinic logo and theme',
            'lab:view' => 'View labs',
            'lab:create' => 'Create labs',
            'lab:edit' => 'Edit labs',
            'lab:delete' => 'Delete labs',
            'labWork:view' => 'View lab works',
            'labWork:create' => 'Create lab works',
            'labWork:edit' => 'Edit lab works',
            'labWork:markReceived' => 'Mark lab works received',
            'labWork:cancel' => 'Cancel lab works',
            'prescription:view' => 'View prescriptions',
            'prescription:write' => 'Write prescriptions',
            'medicine:manage' => 'Manage medicines',
        ];
    }

    /**
     * @return array<string, array<string, bool>>
     */
    public static function matrix(): array
    {
        $owner = array_fill_keys(array_keys(self::labels()), true);

        $clinical = $owner;
        foreach ([
            'patient:delete',
            'treatment:delete',
            'invoice:delete',
            'payment:edit',
            'payment:delete',
            'payment:deduct',
            'invoiceItem:void',
            'invoiceItem:repriceDone',
            'cashMovement:withdraw',
            'inventory:create',
            'inventory:edit',
            'inventory:delete',
            'inventory:restore',
            'staff:view',
            'staff:create',
            'staff:edit',
            'staff:toggleActive',
            'dashboard:financials',
            'expense:view',
            'expense:create',
            'treasury:view',
            'treasury:close',
            'treasury:history',
            'treasury:reopen',
            'treasury:review',
            'cashMovement:create',
            'reports:view',
            'auditLog:view',
            'clinic:branding',
            'lab:create',
            'lab:edit',
            'lab:delete',
            'labWork:cancel',
            'waitlist:view',
            'waitlist:manage',
        ] as $denied) {
            $clinical[$denied] = false;
        }

        $receptionist = $owner;
        foreach ([
            'patient:delete',
            'patient:viewMedicalHistory',
            'toothRecord:create',
            'treatment:delete',
            'invoice:delete',
            'invoice:refund',
            'invoiceItem:void',
            'invoiceItem:repriceDone',
            'payment:edit',
            'payment:delete',
            'payment:deduct',
            'expense:create',
            'cashMovement:withdraw',
            'dashboard:financials',
            'inventory:create',
            'inventory:edit',
            'inventory:delete',
            'inventory:restore',
            'staff:view',
            'staff:create',
            'staff:edit',
            'staff:toggleActive',
            'treasury:history',
            'treasury:reopen',
            'treasury:review',
            'reports:view',
            'auditLog:view',
            'clinic:branding',
            'labWork:cancel',
            'prescription:write',
            'medicine:manage',
            'waitlist:view',
            'waitlist:manage',
        ] as $denied) {
            $receptionist[$denied] = false;
        }

        $clinical['inventory:alerts'] = false;
        $receptionist['treatment:change_price'] = false;

        return [
            'owner' => $owner,
            'doctor' => $clinical,
            'receptionist' => $receptionist,
        ];
    }

    /**
     * Access the API grants today, before an owner saves a change.
     * This is the starting value on the clinic permissions screen.
     *
     * @return array<string, array<string, bool>>
     */
    public static function baseline(): array
    {
        $allow = array_fill_keys(array_keys(self::labels()), true);

        $ownerOnly = [
            'patient:delete',
            'appointment:delete',
            'treatment:delete',
            'invoice:delete',
            'payment:edit',
            'payment:delete',
            'inventory:create',
            'inventory:edit',
            'inventory:delete',
            'inventory:restore',
            'staff:view',
            'staff:create',
            'staff:edit',
            'staff:toggleActive',
            'reports:view',
            'auditLog:view',
            'clinic:branding',
            'waitlist:view',
            'waitlist:manage',
            'treasury:history',
            'treasury:reopen',
            'treasury:review',
            'payment:deduct',
            'invoiceItem:void',
            'invoiceItem:repriceDone',
            'cashMovement:withdraw',
        ];

        $doctor = $allow;
        $receptionist = $allow;

        foreach ($ownerOnly as $key) {
            $doctor[$key] = false;
            $receptionist[$key] = false;
        }

        $receptionist['patient:viewMedicalHistory'] = false;
        $receptionist['invoice:refund'] = false;
        $receptionist['expense:create'] = false;
        $receptionist['dashboard:financials'] = false;
        $receptionist['toothRecord:view'] = false;
        $receptionist['toothRecord:create'] = false;

        $doctor['inventory:alerts'] = false;

        $doctor['dashboard:financials'] = false;
        $doctor['expense:view'] = false;
        $doctor['expense:create'] = false;

        foreach (['treasury:view', 'treasury:close', 'cashMovement:create'] as $key) {
            $doctor[$key] = false;
        }

        $receptionist['treatment:change_price'] = false;

        $doctor['lab:create'] = false;
        $doctor['lab:edit'] = false;
        $doctor['lab:delete'] = false;
        $doctor['labWork:cancel'] = false;
        $receptionist['labWork:cancel'] = false;

        $receptionist['prescription:write'] = false;
        $receptionist['medicine:manage'] = false;

        return [
            'owner' => $allow,
            'doctor' => $doctor,
            'receptionist' => $receptionist,
        ];
    }
}
