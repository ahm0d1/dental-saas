<?php

namespace Tests\Feature\Middleware;

use App\Enums\TenantStatus;
use App\Models\Tenant;
use App\Models\User;
use App\Support\Tenancy\CurrentTenant;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Str;
use Laravel\Sanctum\Sanctum;
use Tests\TestCase;

class EnsureTenantAccessTest extends TestCase
{
    use RefreshDatabase;

    public function test_user_without_a_tenant_id_is_forbidden(): void
    {
        $user = User::factory()->make(['tenant_id' => null]);

        Sanctum::actingAs($user, ['*']);

        $this->withHeader('Accept-Language', 'en')
            ->getJson('/api/v1/patients')
            ->assertStatus(403)
            ->assertExactJson(['message' => 'Unauthorized or missing tenant context.']);
    }

    public function test_user_of_an_inactive_tenant_can_read(): void
    {
        $user = $this->suspendedUser();

        Sanctum::actingAs($user, ['*']);

        $this->getJson('/api/v1/patients')->assertOk();
    }

    public function test_suspended_clinic_writes_are_read_only(): void
    {
        $user = $this->suspendedUser();
        Sanctum::actingAs($user, ['*']);

        $expected = [
            'status' => 'error',
            'message' => 'This clinic is suspended and read-only. You can view records, but not change them. Please contact support.',
            'code' => 'tenant_suspended',
        ];

        $this->withHeader('Accept-Language', 'en')
            ->postJson('/api/v1/patients', ['full_name' => 'New patient'])
            ->assertStatus(403)
            ->assertExactJson($expected);

        $this->withHeader('Accept-Language', 'en')
            ->putJson('/api/v1/auth/me', ['name' => 'Changed'])
            ->assertStatus(403)
            ->assertExactJson($expected);

        $this->withHeader('Accept-Language', 'en')
            ->deleteJson('/api/v1/auth/me/avatar')
            ->assertStatus(403)
            ->assertExactJson($expected);
    }

    public function test_suspended_clinic_can_log_out_and_the_token_is_revoked(): void
    {
        $user = $this->suspendedUser();
        $token = $user->createToken('web');

        $this->withToken($token->plainTextToken)
            ->postJson('/api/v1/auth/logout')
            ->assertOk()
            ->assertJsonPath('status', 'success');

        $this->assertDatabaseMissing('personal_access_tokens', [
            'id' => $token->accessToken->id,
        ]);
    }

    public function test_user_of_an_active_tenant_passes_through(): void
    {
        $tenant = Tenant::factory()->create(['status' => TenantStatus::ACTIVE]);
        app(CurrentTenant::class)->set($tenant->id);
        $user = User::factory()->create(['tenant_id' => $tenant->id]);

        Sanctum::actingAs($user, ['*']);

        $this->getJson('/api/v1/patients')->assertOk();

        $this->postJson('/api/v1/patients', [])
            ->assertJsonMissing(['code' => 'tenant_suspended']);
    }

    public function test_deactivated_user_with_an_existing_token_is_forbidden(): void
    {
        $tenant = Tenant::factory()->create(['status' => TenantStatus::ACTIVE]);
        app(CurrentTenant::class)->set($tenant->id);
        $user = User::factory()->create(['tenant_id' => $tenant->id]);
        $token = $user->createToken('web')->plainTextToken;

        $user->forceFill(['is_active' => false])->save();

        $this->withToken($token)
            ->withHeader('Accept-Language', 'en')
            ->getJson('/api/v1/patients')
            ->assertStatus(403)
            ->assertExactJson(['message' => 'This account has been deactivated.']);
    }

    public function test_user_whose_tenant_row_is_missing_gets_a_generic_inactive_response(): void
    {
        $missingTenantId = (string) Str::uuid();
        app(CurrentTenant::class)->set($missingTenantId);
        $user = User::factory()->make([
            'id' => (string) Str::uuid(),
            'tenant_id' => $missingTenantId,
        ]);

        Sanctum::actingAs($user, ['*']);

        // Even a read is refused, and the body carries no tenant_suspended code.
        $this->withHeader('Accept-Language', 'en')
            ->getJson('/api/v1/patients')
            ->assertStatus(403)
            ->assertExactJson([
                'message' => 'This clinic is suspended and read-only. You can view records, but not change them. Please contact support.',
            ]);
    }

    private function suspendedUser(): User
    {
        $tenant = Tenant::factory()->create(['status' => TenantStatus::INACTIVE]);
        app(CurrentTenant::class)->set($tenant->id);

        return User::factory()->create(['tenant_id' => $tenant->id]);
    }
}
