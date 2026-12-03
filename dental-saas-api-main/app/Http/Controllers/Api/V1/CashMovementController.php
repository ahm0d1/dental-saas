<?php

namespace App\Http\Controllers\Api\V1;

use App\Http\Controllers\Controller;
use App\Http\Requests\V1\Treasury\IndexCashMovementRequest;
use App\Http\Requests\V1\Treasury\StoreCashMovementRequest;
use App\Http\Resources\V1\CashMovementResource;
use App\Models\CashMovement;
use App\Models\User;
use App\Services\CashMovementService;
use App\Treasury\BusinessDay;
use Illuminate\Foundation\Auth\Access\AuthorizesRequests;
use Illuminate\Http\JsonResponse;

class CashMovementController extends Controller
{
    use AuthorizesRequests;

    public function __construct(
        private readonly CashMovementService $cashMovementService,
        private readonly BusinessDay $businessDay,
    ) {}

    public function index(IndexCashMovementRequest $request): JsonResponse
    {
        $date = $request->validated('date') ?? $this->businessDay->forNewEntry();

        $this->authorize('viewDay', [CashMovement::class, $date]);

        return $this->successResponse(
            CashMovementResource::collection($this->cashMovementService->forDay($date)),
            'Cash movements retrieved successfully.'
        );
    }

    public function store(StoreCashMovementRequest $request): JsonResponse
    {
        /** @var User $actor */
        $actor = $request->user();

        $movement = $this->cashMovementService->create($request->validated(), $actor);

        return $this->successResponse(
            new CashMovementResource($movement),
            'Cash movement recorded successfully.',
            201
        );
    }

    public function destroy(CashMovement $cashMovement): JsonResponse
    {
        $this->cashMovementService->delete($cashMovement);

        return $this->successResponse(null, 'Cash movement deleted successfully.');
    }
}
