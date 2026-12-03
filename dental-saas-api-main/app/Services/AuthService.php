<?php

namespace App\Services;

use App\Models\AdminUser;
use App\Models\User;
use Illuminate\Auth\Events\PasswordReset;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Hash;
use Illuminate\Support\Facades\Password;
use Illuminate\Support\Str;
use Illuminate\Validation\ValidationException;

class AuthService
{
    public function loginUser(array $credentials, string $device = 'api_token'): array
    {
        $user = User::withoutGlobalScope('tenant')
            ->with(['tenant', 'clinicMembers.roles'])
            ->where('email', $credentials['email'])
            ->first();

        if (! $this->passwordMatches($credentials['password'], $user?->password_hash)) {
            throw ValidationException::withMessages([
                'email' => [__('errors.invalid_credentials')],
            ]);
        }

        if (! $user->is_active) {
            throw ValidationException::withMessages([
                'email' => [__('errors.account_deactivated')],
            ]);
        }

        if ($user->tenant_id) {
            $membership = $user->membershipForClinicId((string) $user->tenant_id);

            if ($membership && $membership->is_active === false) {
                throw ValidationException::withMessages([
                    'email' => [__('errors.account_deactivated')],
                ]);
            }
        }

        return [
            'user' => $user,
            'token' => $user->createToken($device)->plainTextToken,
        ];
    }

    public function loginAdmin(array $credentials, string $device = 'admin_api_token'): string
    {
        $admin = AdminUser::where('email', $credentials['email'])->first();

        if (! $this->passwordMatches($credentials['password'], $admin?->password_hash)) {
            throw ValidationException::withMessages([
                'email' => [__('errors.invalid_credentials')],
            ]);
        }

        if (! $admin->is_active) {
            throw ValidationException::withMessages([
                'email' => [__('errors.account_deactivated')],
            ]);
        }

        return $admin->createToken($device, ['*'], now()->addHours(12))->plainTextToken;
    }

    /**
     * An unknown email still pays the hashing cost, so response time does not reveal which emails exist.
     */
    private function passwordMatches(string $password, ?string $hash): bool
    {
        if ($hash === null) {
            Hash::make($password);

            return false;
        }

        return Hash::check($password, $hash);
    }

    /**
     * Sets the new password and signs the user out of every device.
     * Returns false when the reset token is invalid or expired.
     *
     * @param  array{email: string, password: string, password_confirmation: string, token: string}  $credentials
     */
    public function resetPassword(array $credentials): bool
    {
        $status = Password::reset($credentials, function (User $user, string $password): void {
            DB::transaction(function () use ($user, $password): void {
                $user->forceFill(['password_hash' => Hash::make($password)])
                    ->setRememberToken(Str::random(60));
                $user->save();
                $user->tokens()->delete();
            });

            event(new PasswordReset($user));
        });

        return $status === Password::PASSWORD_RESET;
    }

    public function logoutUser(User $user): void
    {
        $user->currentAccessToken()->delete();
    }

    public function logoutAdmin(AdminUser $admin): void
    {
        $admin->currentAccessToken()->delete();
    }
}
