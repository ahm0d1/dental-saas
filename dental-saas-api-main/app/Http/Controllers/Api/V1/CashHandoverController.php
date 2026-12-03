<?php

namespace App\Http\Controllers\Api\V1;

use App\Http\Controllers\Controller;
use App\Http\Requests\V1\Treasury\CashHandoverCountRequest;
use App\Http\Requests\V1\Treasury\ReviewDifferenceRequest;
use App\Models\CashHandover;
use App\Models\User;
use App\Treasury\CashHandovers;
use App\Treasury\DailyTreasuryReport;
use App\Treasury\DifferenceReviews;
use App\Treasury\TreasuryAccess;
use Illuminate\Http\JsonResponse;

class CashHandoverController extends Controller
{
    public function __construct(
        private readonly CashHandovers $handovers,
        private readonly DailyTreasuryReport $report,
        private readonly TreasuryAccess $access,
        private readonly DifferenceReviews $reviews,
    ) {}

    public function store(CashHandoverCountRequest $request): JsonResponse
    {
        $actor = $this->actor($request);
        $handover = $this->handovers->handOver($actor, (string) $request->validated('counted_cash'), $this->notes($request));

        return $this->successResponse($this->payload($actor, $handover), 'Cash handed over successfully.', 201);
    }

    public function receive(CashHandoverCountRequest $request, CashHandover $handover): JsonResponse
    {
        $actor = $this->actor($request);
        $handover = $this->handovers->receive($handover, $actor, (string) $request->validated('counted_cash'), $this->notes($request));

        return $this->successResponse($this->payload($actor, $handover), 'Cash received successfully.');
    }

    public function review(ReviewDifferenceRequest $request, CashHandover $handover): JsonResponse
    {
        /** @var User $actor */
        $actor = $request->user();
        abort_unless($this->access->canReview($actor), 403, __('errors.insufficient_permissions'));

        $note = $request->validated('note');
        $handover = $this->reviews->reviewHandover($handover, $actor, is_string($note) ? $note : null);

        return $this->successResponse($this->payload($actor, $handover), 'Difference reviewed successfully.');
    }

    /**
     * @return array<string, mixed>
     */
    private function payload(User $actor, CashHandover $handover): array
    {
        $payload = $this->report->handoverPayload($handover->load(['handedBy', 'receivedBy', 'reviewedBy']));

        return $this->access->can($actor, 'treasury:history') ? $payload : DailyTreasuryReport::handoverWithoutAmounts($payload);
    }

    private function actor(CashHandoverCountRequest $request): User
    {
        /** @var User $user */
        $user = $request->user();
        abort_unless($this->access->can($user, 'treasury:close'), 403, __('errors.insufficient_permissions'));

        return $user;
    }

    private function notes(CashHandoverCountRequest $request): ?string
    {
        $notes = $request->validated('notes');

        return is_string($notes) ? $notes : null;
    }
}
