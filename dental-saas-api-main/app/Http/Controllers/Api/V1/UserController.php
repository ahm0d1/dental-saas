<?php

namespace App\Http\Controllers\Api\V1;

use App\Http\Controllers\Controller;
use App\Http\Requests\V1\Doctor\DoctorAvailabilityRequest;
use App\Http\Requests\V1\Doctor\ListDoctorsRequest;
use App\Http\Requests\V1\Staff\IndexStaffRequest;
use App\Http\Requests\V1\Staff\StoreStaffRequest;
use App\Http\Requests\V1\Staff\UpdateStaffRequest;
use App\Http\Resources\V1\DoctorAvailabilityResource;
use App\Http\Resources\V1\DoctorResource;
use App\Http\Resources\V1\StaffResource;
use App\Models\User;
use App\Services\DoctorAvailabilityService;
use App\Services\UserService;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;

class UserController extends Controller
{
    public function __construct(
        private readonly UserService $userService,
        private readonly DoctorAvailabilityService $doctorAvailabilityService,
    ) {}

    public function index(IndexStaffRequest $request): JsonResponse
    {
        $staff = $this->userService->list($request->filters(), $request->perPage());

        return $this->paginatedResponse(
            StaffResource::collection($staff),
            'Staff retrieved successfully.'
        );
    }

    public function store(StoreStaffRequest $request): JsonResponse
    {
        $user = $this->userService->create($request->validated());

        return $this->successResponse(
            new StaffResource($user),
            'Staff member created successfully.',
            201
        );
    }

    public function update(UpdateStaffRequest $request, User $user): JsonResponse
    {
        $updatedUser = $this->userService->update($user, $request->validated(), $request->user());

        return $this->successResponse(
            new StaffResource($updatedUser),
            'Staff member updated successfully.'
        );
    }

    public function toggleActive(Request $request, User $user): JsonResponse
    {
        $updatedUser = $this->userService->toggleActive($user, $request->user());

        return $this->successResponse(
            new StaffResource($updatedUser),
            'Staff active status updated successfully.'
        );
    }

    public function doctorAvailability(DoctorAvailabilityRequest $request): JsonResponse
    {
        $validated = $request->validated();
        $availability = $this->doctorAvailabilityService->listForCurrentTenant(
            $validated['date_from'] ?? null,
            $validated['date_to'] ?? null,
        );

        return $this->successResponse(
            DoctorAvailabilityResource::collection($availability),
            'Doctor availability retrieved successfully.'
        );
    }

    public function doctors(ListDoctorsRequest $request): JsonResponse
    {
        $doctors = $this->userService->listDoctors($request->day());

        return $this->successResponse(
            DoctorResource::collection($doctors),
            'Doctors retrieved successfully.'
        );
    }
}
