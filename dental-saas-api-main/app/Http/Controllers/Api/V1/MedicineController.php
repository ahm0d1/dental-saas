<?php

namespace App\Http\Controllers\Api\V1;

use App\Http\Controllers\Controller;
use App\Http\Requests\V1\Medicine\IndexMedicineRequest;
use App\Http\Requests\V1\Medicine\StoreMedicineRequest;
use App\Http\Requests\V1\Medicine\UpdateMedicineRequest;
use App\Http\Resources\V1\MedicineResource;
use App\Models\Medicine;
use App\Services\MedicineService;
use Illuminate\Foundation\Auth\Access\AuthorizesRequests;
use Illuminate\Http\JsonResponse;

class MedicineController extends Controller
{
    use AuthorizesRequests;

    public function __construct(private readonly MedicineService $medicines) {}

    public function index(IndexMedicineRequest $request): JsonResponse
    {
        $isActive = $request->exists('is_active')
            ? $request->boolean('is_active')
            : true;

        $search = $request->validated('search');

        $medicines = $this->medicines->list(
            is_string($search) ? $search : null,
            $isActive,
            $this->perPage($request),
        );

        return $this->paginatedResponse(
            MedicineResource::collection($medicines),
            'Medicines retrieved successfully.'
        );
    }

    public function store(StoreMedicineRequest $request): JsonResponse
    {
        $medicine = $this->medicines->create($request->validated());

        return $this->successResponse(
            new MedicineResource($medicine),
            $medicine->wasRecentlyCreated
                ? 'Medicine created successfully.'
                : 'Medicine restored successfully.',
            $medicine->wasRecentlyCreated ? 201 : 200,
        );
    }

    public function update(UpdateMedicineRequest $request, Medicine $medicine): JsonResponse
    {
        $medicine = $this->medicines->update($medicine, $request->validated());

        return $this->successResponse(
            new MedicineResource($medicine),
            'Medicine updated successfully.'
        );
    }

    public function deactivate(Medicine $medicine): JsonResponse
    {
        $this->authorize('deactivate', $medicine);

        return $this->successResponse(
            new MedicineResource($this->medicines->deactivate($medicine)),
            'Medicine deactivated successfully.'
        );
    }

    public function restore(Medicine $medicine): JsonResponse
    {
        $this->authorize('restore', $medicine);

        return $this->successResponse(
            new MedicineResource($this->medicines->restore($medicine)),
            'Medicine restored successfully.'
        );
    }

    private function perPage(IndexMedicineRequest $request): int
    {
        return max(1, min((int) $request->input('per_page', 15), 100));
    }
}
