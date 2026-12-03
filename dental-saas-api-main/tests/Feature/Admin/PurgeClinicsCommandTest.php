<?php

namespace Tests\Feature\Admin;

use App\Enums\TenantStatus;
use App\Models\AdminAuditLog;
use App\Models\AdminUser;
use App\Models\ClinicMember;
use App\Models\Patient;
use App\Models\Tenant;
use App\Models\User;
use App\Support\Tenancy\CurrentTenant;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Storage;
use Tests\TestCase;

class PurgeClinicsCommandTest extends TestCase
{
    use PlatformAdminHelpers;

    private AdminUser $admin;

    protected function setUp(): void
    {
        parent::setUp();

        Storage::fake('media');
        Storage::fake('avatars');
        $this->admin = AdminUser::factory()->create(['email' => 'root@example.com']);
    }

    public function test_an_active_clinic_is_refused_and_nothing_is_deleted(): void
    {
        $test = $this->suspendedClinic('Test Clinic', 'test-clinic');
        $real = Tenant::factory()->create(['name' => 'Real Clinic', 'subdomain' => 'real-clinic']);

        $this->artisan('clinic:purge', ['subdomains' => ['test-clinic', 'real-clinic'], '--admin' => 'root@example.com'])
            ->expectsOutputToContain('Clinic is not suspended: real-clinic')
            ->expectsOutputToContain('Nothing was deleted.')
            ->assertFailed();

        $this->assertDatabaseHas('tenants', ['id' => $test->id]);
        $this->assertDatabaseHas('tenants', ['id' => $real->id]);
    }

    public function test_unknown_clinic_or_admin_is_refused(): void
    {
        $this->suspendedClinic('Test Clinic', 'test-clinic');

        $this->artisan('clinic:purge', ['subdomains' => ['missing'], '--admin' => 'root@example.com'])
            ->expectsOutputToContain('Clinic not found: missing')
            ->assertFailed();

        $this->artisan('clinic:purge', ['subdomains' => ['test-clinic'], '--admin' => 'nobody@example.com'])
            ->expectsOutputToContain('No active platform admin with that email.')
            ->assertFailed();

        $this->admin->forceFill(['is_active' => false])->save();
        $this->artisan('clinic:purge', ['subdomains' => ['test-clinic'], '--admin' => 'root@example.com'])
            ->assertFailed();

        $this->assertDatabaseHas('tenants', ['subdomain' => 'test-clinic']);
    }

    public function test_dry_run_deletes_nothing(): void
    {
        $clinic = $this->suspendedClinic('Test Clinic', 'Test-Clinic');
        $this->makeClinicUser($clinic, 'owner');

        $this->artisan('clinic:purge', ['subdomains' => ['test-clinic'], '--admin' => 'ROOT@example.com', '--dry-run' => true])
            ->expectsOutputToContain('Dry run: nothing was deleted.')
            ->assertSuccessful();

        $this->assertDatabaseHas('tenants', ['id' => $clinic->id]);
    }

    public function test_no_interaction_refuses(): void
    {
        $clinic = $this->suspendedClinic('Test Clinic', 'test-clinic');

        $this->artisan('clinic:purge', ['subdomains' => ['test-clinic'], '--admin' => 'root@example.com', '--no-interaction' => true])
            ->assertFailed();

        $this->assertDatabaseHas('tenants', ['id' => $clinic->id]);
    }

    public function test_name_mismatch_skips_that_clinic_only(): void
    {
        $first = $this->suspendedClinic('First Test', 'first-test');
        $second = $this->suspendedClinic('Second Test', 'second-test');

        $this->artisan('clinic:purge', ['subdomains' => ['first-test', 'second-test'], '--admin' => 'root@example.com'])
            ->expectsQuestion('Type the clinic name to delete "First Test"', 'first test')
            ->expectsQuestion('Type the clinic name to delete "Second Test"', 'Second Test')
            ->expectsOutputToContain('Name does not match. Skipped first-test.')
            ->assertFailed();

        $this->assertDatabaseHas('tenants', ['id' => $first->id]);
        $this->assertDatabaseMissing('tenants', ['id' => $second->id]);
    }

    public function test_purges_suspended_clinics_and_keeps_the_real_one(): void
    {
        $real = Tenant::factory()->create(['name' => 'Real Clinic', 'subdomain' => 'real-clinic']);
        $first = $this->suspendedClinic('First Test', 'first-test');
        $second = $this->suspendedClinic('Second Test', 'second-test');

        $shared = $this->makeClinicUser($first, 'owner');
        $this->grantMembership($real, $shared, 'doctor');
        $onlyTest = $this->makeClinicUser($first, 'doctor');
        $realOwner = $this->makeClinicUser($real, 'owner');
        $this->makeClinicUser($second, 'owner');

        app(CurrentTenant::class)->set($first->id);
        Patient::factory()->create(['tenant_id' => $first->id]);
        app(CurrentTenant::class)->set($real->id);
        $realPatient = Patient::factory()->create(['tenant_id' => $real->id]);
        app(CurrentTenant::class)->clear();

        $this->artisan('clinic:purge', ['subdomains' => ['first-test', 'second-test'], '--admin' => 'root@example.com'])
            ->expectsOutputToContain('User moved: '.$shared->email.' -> Real Clinic')
            ->expectsQuestion('Type the clinic name to delete "First Test"', 'First Test')
            ->expectsQuestion('Type the clinic name to delete "Second Test"', 'Second Test')
            ->assertSuccessful();

        $this->assertDatabaseMissing('tenants', ['id' => $first->id]);
        $this->assertDatabaseMissing('tenants', ['id' => $second->id]);
        $this->assertDatabaseHas('tenants', ['id' => $real->id]);
        $this->assertDatabaseHas('patients', ['id' => $realPatient->id]);
        $this->assertSame(0, DB::table('patients')->where('tenant_id', $first->id)->count());

        $moved = User::query()->withoutGlobalScope('tenant')->findOrFail($shared->id);
        $this->assertSame($real->id, $moved->tenant_id);
        $this->assertNull(User::query()->withoutGlobalScope('tenant')->find($onlyTest->id));
        $this->assertNotNull(User::query()->withoutGlobalScope('tenant')->find($realOwner->id));

        $log = AdminAuditLog::query()->where('action', 'clinic.deleted')->where('target_id', $first->id)->sole();
        $this->assertSame($this->admin->id, $log->admin_user_id);
        $this->assertSame('cli', $log->after_values['source']);
    }

    private function suspendedClinic(string $name, string $subdomain): Tenant
    {
        return Tenant::factory()->create([
            'name' => $name,
            'subdomain' => $subdomain,
            'status' => TenantStatus::INACTIVE,
            'suspended_at' => now(),
        ]);
    }

    private function grantMembership(Tenant $clinic, User $user, string $role): void
    {
        $member = ClinicMember::query()->create([
            'clinic_id' => $clinic->id,
            'user_id' => $user->id,
            'is_active' => true,
        ]);
        $roleId = DB::table('roles')->where('name', $role)->value('id');
        $member->roles()->sync([(int) $roleId]);
    }
}
