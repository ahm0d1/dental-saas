<?php

namespace Tests\Feature\Waitlist;

use App\Support\Roles\ClinicPermissionCatalog;
use Tests\TestCase;

class WaitlistPermissionCatalogTest extends TestCase
{
    public function test_matrix_matches_baseline_for_waitlist_keys(): void
    {
        foreach (['waitlist:view', 'waitlist:manage'] as $key) {
            foreach (['owner', 'doctor', 'receptionist'] as $role) {
                $this->assertSame(
                    ClinicPermissionCatalog::baseline()[$role][$key],
                    ClinicPermissionCatalog::matrix()[$role][$key],
                    $role.' '.$key,
                );
                $this->assertSame($role === 'owner', ClinicPermissionCatalog::baseline()[$role][$key]);
            }
        }
    }
}
