<?php

namespace App\Enums;

/**
 * Modules the platform admin can turn off for one clinic (tenants.disabled_modules).
 * Everything else (patients, appointments, treatments, invoices, payments, expenses,
 * staff, X-rays) is part of every clinic.
 */
enum ClinicModule: string
{
    case INVENTORY = 'inventory';
    case PRESCRIPTIONS = 'prescriptions';
    case LABS = 'labs';
    case WAITLIST = 'waitlist';
    case TREASURY = 'treasury';
    case ONLINE_BOOKING = 'online_booking';
    case WHATSAPP = 'whatsapp';

    /**
     * Clinic permission keys of this module, by prefix.
     *
     * @return list<string>
     */
    public function permissionPrefixes(): array
    {
        return match ($this) {
            self::INVENTORY => ['inventory:'],
            self::PRESCRIPTIONS => ['prescription:', 'medicine:'],
            self::LABS => ['lab:', 'labWork:'],
            self::WAITLIST => ['waitlist:'],
            self::TREASURY => ['treasury:', 'cashMovement:'],
            self::ONLINE_BOOKING, self::WHATSAPP => [],
        };
    }

    public function owns(string $permission): bool
    {
        foreach ($this->permissionPrefixes() as $prefix) {
            if (str_starts_with($permission, $prefix)) {
                return true;
            }
        }

        return false;
    }
}
