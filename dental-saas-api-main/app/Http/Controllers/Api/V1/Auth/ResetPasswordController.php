<?php

namespace App\Http\Controllers\Api\V1\Auth;

use App\Http\Controllers\Controller;
use App\Http\Requests\V1\Auth\ResetPasswordRequest;
use App\Services\AuthService;
use Illuminate\Http\JsonResponse;

class ResetPasswordController extends Controller
{
    public function __construct(private readonly AuthService $authService) {}

    public function __invoke(ResetPasswordRequest $request): JsonResponse
    {
        $reset = $this->authService->resetPassword(
            $request->only('email', 'password', 'password_confirmation', 'token')
        );

        if (! $reset) {
            return $this->errorResponse(__('errors.password_reset_link_invalid'), 422);
        }

        return $this->successResponse(null, 'Your password has been reset successfully.');
    }
}
