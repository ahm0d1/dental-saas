<?php

namespace Tests\Feature\Admin;

use App\Models\Tenant;
use Illuminate\Support\Facades\DB;
use Tests\TestCase;

class AdminSearchTest extends TestCase
{
    use PlatformAdminHelpers;

    public function test_clinic_search_ignores_case(): void
    {
        $this->actingAsPlatformAdmin();
        $clinic = Tenant::factory()->create(['name' => 'Smile Expert Clinic', 'subdomain' => 'Dental']);
        Tenant::factory()->create(['name' => 'Other', 'subdomain' => 'other']);

        $this->getJson('/admin/clinics?search=smile%20expert')
            ->assertOk()
            ->assertJsonPath('data.meta.total', 1)
            ->assertJsonPath('data.items.0.id', $clinic->id);

        $this->getJson('/admin/clinics?search=DENTAL')
            ->assertOk()
            ->assertJsonPath('data.meta.total', 1)
            ->assertJsonPath('data.items.0.id', $clinic->id);
    }

    public function test_user_search_ignores_case(): void
    {
        $this->actingAsPlatformAdmin();
        $clinic = Tenant::factory()->create();
        $user = $this->makeClinicUser($clinic, 'doctor');
        $this->makeClinicUser($clinic, 'receptionist');
        DB::table('users')->where('id', $user->id)->update([
            'name' => 'Mona Hassan',
            'email' => 'Mona.Hassan@Example.com',
        ]);

        $this->getJson('/admin/users?search=mona%20hassan')
            ->assertOk()
            ->assertJsonPath('data.meta.total', 1)
            ->assertJsonPath('data.items.0.id', $user->id);

        $this->getJson('/admin/users?search=mona.hassan@example')
            ->assertOk()
            ->assertJsonPath('data.meta.total', 1);
    }

    public function test_membership_search_ignores_case(): void
    {
        $this->actingAsPlatformAdmin();
        $clinic = Tenant::factory()->create(['name' => 'Nile Dental', 'subdomain' => 'nile-dental']);
        $other = Tenant::factory()->create(['name' => 'Other', 'subdomain' => 'other']);
        $user = $this->makeClinicUser($clinic, 'doctor');
        $this->makeClinicUser($other, 'doctor');
        DB::table('users')->where('id', $user->id)->update(['name' => 'Karim Adel']);

        $this->getJson('/admin/memberships?search=KARIM')
            ->assertOk()
            ->assertJsonPath('data.meta.total', 1);

        $this->getJson('/admin/memberships?search=nile%20DENTAL')
            ->assertOk()
            ->assertJsonPath('data.meta.total', 1);
    }
}
