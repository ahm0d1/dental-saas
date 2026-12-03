<?php

namespace App\Http\Controllers\Api\V1;

use App\Http\Controllers\Controller;
use App\Http\Requests\V1\ToothNote\StoreToothNoteRequest;
use App\Http\Resources\V1\ToothNoteResource;
use App\Models\Patient;
use App\Models\ToothNote;
use App\Models\User;
use App\Services\ToothNoteService;
use Illuminate\Foundation\Auth\Access\AuthorizesRequests;
use Illuminate\Http\JsonResponse;

class ToothNoteController extends Controller
{
    use AuthorizesRequests;

    public function __construct(private readonly ToothNoteService $toothNotes) {}

    public function index(Patient $patient): JsonResponse
    {
        $this->authorize('viewAny', [ToothNote::class, $patient]);

        return $this->successResponse(
            ToothNoteResource::collection($this->toothNotes->listForPatient($patient)),
            'Tooth notes retrieved successfully.'
        );
    }

    public function store(StoreToothNoteRequest $request, Patient $patient): JsonResponse
    {
        /** @var array{patient_treatment_tooth_id: string, body: string} $data */
        $data = $request->validated();

        $note = $this->toothNotes->create($patient, $data, $this->actor($request));

        return $this->successResponse(
            new ToothNoteResource($note),
            'Tooth note created successfully.',
            201,
        );
    }

    public function destroy(ToothNote $toothNote): JsonResponse
    {
        $this->authorize('delete', $toothNote);

        $this->toothNotes->delete($toothNote);

        return $this->successResponse(null, 'Tooth note deleted successfully.');
    }

    private function actor(StoreToothNoteRequest $request): User
    {
        /** @var User $user */
        $user = $request->user();

        return $user;
    }
}
