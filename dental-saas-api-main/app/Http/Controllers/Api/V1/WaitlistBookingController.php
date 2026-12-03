<?php

namespace App\Http\Controllers\Api\V1;

use App\Http\Controllers\Controller;
use App\Http\Requests\V1\Waitlist\BookWaitlistEntryRequest;
use App\Http\Resources\V1\AppointmentResource;
use App\Http\Resources\V1\WaitlistEntryResource;
use App\Models\User;
use App\Models\WaitlistEntry;
use App\Services\Waitlist\WaitlistBookingService;
use App\Traits\ApiResponse;
use Illuminate\Foundation\Auth\Access\AuthorizesRequests;
use Illuminate\Http\JsonResponse;

class WaitlistBookingController extends Controller
{
    use ApiResponse, AuthorizesRequests;

    public function __construct(
        private readonly WaitlistBookingService $booking,
    ) {}

    public function book(BookWaitlistEntryRequest $request, WaitlistEntry $entry): JsonResponse
    {
        $this->authorize('update', $entry);

        /** @var User $actor */
        $actor = $request->user();
        $result = $this->booking->book($entry, $request->validated(), $actor);

        return $this->successResponse([
            'appointment' => new AppointmentResource($result['appointment']),
            'entry' => new WaitlistEntryResource($result['entry']),
        ], 'Waitlist entry booked.', 201);
    }
}
