<?php

namespace Tests\Feature\Errors;

use App\Models\Tenant;
use App\Models\User;
use App\Support\Tenancy\CurrentTenant;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Route;
use Illuminate\Support\Str;
use Tests\TestCase;

class UniqueViolationResponseTest extends TestCase
{
    use RefreshDatabase;

    public function test_unique_violation_that_passes_validation_returns_422_on_the_field(): void
    {
        $tenant = Tenant::factory()->create();
        app(CurrentTenant::class)->set($tenant->id);
        $user = User::factory()->create(['tenant_id' => $tenant->id]);

        // Same as two requests passing the unique rule at the same moment: the database rejects the second insert.
        // The savepoint keeps the test transaction usable after Postgres rejects the insert.
        Route::post('/api/testing/duplicate-user', function () use ($user) {
            DB::transaction(fn () => DB::table('users')->insert([
                'id' => (string) Str::uuid(),
                'public_id' => (string) Str::uuid(),
                'tenant_id' => $user->tenant_id,
                'name' => 'Copy',
                'email' => $user->email,
                'password_hash' => 'x',
                'role' => 'doctor',
            ]));
        });

        $this->postJson('/api/testing/duplicate-user')
            ->assertStatus(422)
            ->assertJsonPath('status', 'error')
            ->assertJsonValidationErrors(['email']);
    }
}
