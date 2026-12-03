<?php

namespace App\Http\Controllers\Api\V1\Auth;

use App\Http\Controllers\Controller;
use App\Http\Requests\V1\Auth\UpdateProfileRequest;
use App\Http\Resources\V1\UserResource;
use App\Services\UserService;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;

class ProfileController extends Controller
{
    public function show(Request $request): JsonResponse
    {
        return $this->successResponse([
            'user' => new UserResource($request->user()->load('tenant')),
        ]);
    }

    public function update(UpdateProfileRequest $request, UserService $userService): JsonResponse
    {
        $user = $userService->updateProfile($request->user(), $request->validated());

        return $this->successResponse([
            'user' => new UserResource($user->loadMissing('tenant')),
        ], 'Profile updated successfully.');
    }
}
