<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Collection;

/**
 * A clinic is a tenant. tenants.id is the clinic id used by clinic_members.clinic_id.
 *
 * @property int|null $members_count
 * @property int|null $active_members_count
 * @property int|null $active_owner_count
 * @property int|null $doctor_count
 * @property int|null $inactive_membership_count
 * @property int|null $deactivated_owner_count
 * @property int|null $duplicate_name_count
 * @property string|null $last_activity_at
 * @property-read Collection<int, ClinicMember>|null $listedOwners
 */
class Clinic extends Tenant
{
    protected $table = 'tenants';

    /**
     * Other tables point at a clinic through tenant_id, as they do for Tenant.
     * Without this, relations inherited from Tenant (subscriptions, patients, ...)
     * would look for a clinic_id column when used on a Clinic.
     */
    public function getForeignKey(): string
    {
        return 'tenant_id';
    }
}
