<?php

namespace Tests\Feature\Waitlist;

use App\Enums\UserRole;
use App\Enums\WaitlistStatus;
use App\Models\Tenant;
use App\Models\WaitlistEntry;
use App\Policies\WaitlistEntryPolicy;
use App\Support\Tenancy\CurrentTenant;
use Illuminate\Auth\Access\AuthorizationException;
use Illuminate\Contracts\Debug\ExceptionHandler;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\Gate;
use Tests\TestCase;

class WaitlistEntryFoundationTest extends TestCase
{
    public function test_doctor_and_receptionist_are_forbidden_from_the_waitlist(): void
    {
        foreach ([UserRole::DOCTOR, UserRole::RECEPTIONIST] as $role) {
            $this->actingAsTenantUser(role: $role);
            $entry = WaitlistEntry::factory()->create();

            $this->assertAbilityForbidden('viewAny', WaitlistEntry::class);
            $this->assertAbilityForbidden('view', $entry);
            $this->assertAbilityForbidden('create', WaitlistEntry::class);
            $this->assertAbilityForbidden('update', $entry);
            $this->assertAbilityForbidden('delete', $entry);
        }
    }

    public function test_owner_can_view_and_manage_waitlist_entries(): void
    {
        $this->actingAsTenantUser(role: UserRole::OWNER);
        $entry = WaitlistEntry::factory()->create();

        Gate::authorize('viewAny', WaitlistEntry::class);
        Gate::authorize('view', $entry);
        Gate::authorize('create', WaitlistEntry::class);
        Gate::authorize('update', $entry);
        Gate::authorize('delete', $entry);

        $this->assertInstanceOf(WaitlistEntryPolicy::class, Gate::getPolicyFor(WaitlistEntry::class));
    }

    public function test_an_owner_cannot_view_or_update_another_tenants_entry(): void
    {
        $tenantB = Tenant::factory()->create();
        app(CurrentTenant::class)->set($tenantB->id);
        $entry = WaitlistEntry::factory()->create();

        $this->actingAsTenantUser(role: UserRole::OWNER);

        $this->assertAbilityForbidden('view', $entry);
        $this->assertAbilityForbidden('update', $entry);
    }

    public function test_factory_creates_a_waiting_entry(): void
    {
        $this->actingAsTenantUser();

        $entry = WaitlistEntry::factory()->create();

        $this->assertSame(WaitlistStatus::WAITING, $entry->status);
        $this->assertSame(30, $entry->duration_minutes);
        $this->assertNotNull($entry->patient_id);
        $this->assertDatabaseHas('waitlist_entries', [
            'id' => $entry->id,
            'status' => WaitlistStatus::WAITING->value,
            'duration_minutes' => 30,
        ]);
    }

    private function assertAbilityForbidden(string $ability, mixed $arguments): void
    {
        try {
            Gate::authorize($ability, $arguments);
            $this->fail("Expected [{$ability}] to be forbidden.");
        } catch (AuthorizationException $exception) {
            $request = Request::create('/api/v1/waitlist-entries', 'GET');
            $response = app(ExceptionHandler::class)->render($request, $exception);

            $this->assertSame(403, $response->getStatusCode());
        }
    }
}
