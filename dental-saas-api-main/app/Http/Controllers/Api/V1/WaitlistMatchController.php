<?php

namespace App\Http\Controllers\Api\V1;

use App\Http\Controllers\Controller;
use App\Http\Requests\V1\Waitlist\FindWaitlistMatchesRequest;
use App\Http\Resources\V1\WaitlistEntryResource;
use App\Models\WaitlistEntry;
use App\Services\Waitlist\WaitlistMatcher;
use App\Traits\ApiResponse;
use Illuminate\Foundation\Auth\Access\AuthorizesRequests;
use Illuminate\Http\JsonResponse;

class WaitlistMatchController extends Controller
{
    use ApiResponse, AuthorizesRequests;

    public function __construct(
        private readonly WaitlistMatcher $matcher,
    ) {}

    public function matches(FindWaitlistMatchesRequest $request): JsonResponse
    {
        $this->authorize('viewAny', WaitlistEntry::class);

        $matches = $this->matcher->match(
            (string) $request->validated('doctor_id'),
            (string) $request->validated('date'),
            (string) $request->validated('time'),
            (int) $request->validated('duration_minutes'),
            $request->validated('exclude_patient_id'),
        );

        return $this->successResponse(WaitlistEntryResource::collection($matches));
    }
}
