<?php

namespace App\Http\Controllers\Api\V1;

use App\Http\Controllers\Controller;
use App\Http\Requests\V1\Prescription\IndexPrescriptionRequest;
use App\Http\Requests\V1\Prescription\StorePrescriptionImageRequest;
use App\Http\Requests\V1\Prescription\StorePrescriptionRequest;
use App\Http\Requests\V1\Prescription\UpdatePrescriptionRequest;
use App\Http\Resources\V1\PrescriptionResource;
use App\Models\Patient;
use App\Models\Prescription;
use App\Models\Tenant;
use App\Models\User;
use App\Services\PrescriptionService;
use Illuminate\Foundation\Auth\Access\AuthorizesRequests;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Http\UploadedFile;

class PrescriptionController extends Controller
{
    use AuthorizesRequests;

    public function __construct(private readonly PrescriptionService $prescriptions) {}

    public function index(IndexPrescriptionRequest $request, Patient $patient): JsonResponse
    {
        $prescriptions = $this->prescriptions->list($patient, $this->perPage($request));

        return $this->paginatedResponse(
            PrescriptionResource::collection($prescriptions),
            'Prescriptions retrieved successfully.'
        );
    }

    public function store(StorePrescriptionRequest $request, Patient $patient): JsonResponse
    {
        $prescription = $this->prescriptions->create(
            $patient,
            $this->actor($request),
            $request->validated(),
        );

        return $this->successResponse(
            new PrescriptionResource($prescription),
            'Prescription created successfully.',
            201,
        );
    }

    public function show(Prescription $prescription): JsonResponse
    {
        $this->authorize('view', $prescription);

        return $this->successResponse(
            new PrescriptionResource($prescription->load(['items', 'doctor'])),
            'Prescription retrieved successfully.'
        );
    }

    public function update(UpdatePrescriptionRequest $request, Prescription $prescription): JsonResponse
    {
        $prescription = $this->prescriptions->update(
            $prescription,
            $this->actor($request),
            $request->validated(),
        );

        return $this->successResponse(
            new PrescriptionResource($prescription),
            'Prescription updated successfully.'
        );
    }

    public function destroy(Prescription $prescription): JsonResponse
    {
        $this->authorize('delete', $prescription);

        $this->prescriptions->delete($prescription);

        return $this->successResponse(null, 'Prescription deleted successfully.');
    }

    public function storeImage(StorePrescriptionImageRequest $request, Prescription $prescription): JsonResponse
    {
        $file = $request->file('image');

        if (! $file instanceof UploadedFile) {
            abort(422, 'An image is required.');
        }

        $prescription = $this->prescriptions->storeImage($prescription, $file);

        return $this->successResponse(
            new PrescriptionResource($prescription),
            'Prescription image saved successfully.'
        );
    }

    public function template(Request $request): JsonResponse
    {
        $this->authorize('viewAny', Prescription::class);

        $user = $this->actor($request);
        $user->loadMissing('tenant');
        $tenant = $user->tenant;

        if (! $tenant instanceof Tenant) {
            abort(403);
        }

        return $this->successResponse(
            $this->prescriptions->letterhead($tenant),
            'Prescription template retrieved successfully.'
        );
    }

    private function perPage(IndexPrescriptionRequest $request): int
    {
        return max(1, min((int) $request->input('per_page', 15), 100));
    }

    private function actor(Request $request): User
    {
        $user = $request->user();

        if (! $user instanceof User) {
            abort(403);
        }

        return $user;
    }
}
