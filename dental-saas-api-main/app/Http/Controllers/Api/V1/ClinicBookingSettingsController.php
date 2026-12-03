<?php

namespace App\Http\Controllers\Api\V1;

use App\Http\Controllers\Controller;
use App\Http\Requests\V1\Clinic\UpdateClinicBookingSettingsRequest;
use App\Models\Tenant;
use App\Services\ClinicBookingSettingsService;
use App\Support\Tenancy\CurrentTenant;
use Illuminate\Foundation\Auth\Access\AuthorizesRequests;
use Illuminate\Http\JsonResponse;

class ClinicBookingSettingsController extends Controller
{
    use AuthorizesRequests;

    public function __construct(
        private readonly ClinicBookingSettingsService $settings,
    ) {}

    public function show(): JsonResponse
    {
        $tenantId = (string) app(CurrentTenant::class)->id();

        return $this->successResponse($this->settings->present($tenantId));
    }

    public function update(UpdateClinicBookingSettingsRequest $request): JsonResponse
    {
        $tenant = Tenant::query()->findOrFail(app(CurrentTenant::class)->id());
        $this->authorize('updateBookingSettings', $tenant);

        return $this->successResponse(
            $this->settings->update((string) $tenant->id, $request->validated()),
            'Booking settings updated successfully.',
        );
    }
}
