<?php

namespace App\Http\Controllers\Api\V1;

use App\Http\Controllers\Controller;
use App\Http\Requests\V1\Treasury\CloseTreasuryDayRequest;
use App\Http\Requests\V1\Treasury\CountTreasuryDayRequest;
use App\Http\Requests\V1\Treasury\IndexTreasuryDaysRequest;
use App\Http\Requests\V1\Treasury\ReviewDifferenceRequest;
use App\Http\Requests\V1\Treasury\ShowTreasuryDayRequest;
use App\Models\User;
use App\Treasury\BusinessDay;
use App\Treasury\DailyTreasuryReport;
use App\Treasury\DayClosing;
use App\Treasury\DifferenceReviews;
use App\Treasury\TreasuryAccess;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;

class TreasuryController extends Controller
{
    public function __construct(
        private readonly DailyTreasuryReport $report,
        private readonly TreasuryAccess $access,
        private readonly BusinessDay $businessDay,
        private readonly DayClosing $dayClosing,
        private readonly DifferenceReviews $reviews,
    ) {}

    public function status(Request $request): JsonResponse
    {
        $this->authorizeDay($request, $this->businessDay->forNewEntry());

        $actor = $this->actor($request);
        $status = $this->report->status();

        if (! $this->access->canReview($actor)) {
            $status = DailyTreasuryReport::statusWithoutReviews($status);
        }

        // Lets the owner be warned before cash out goes below zero; never sent to a blind counter.
        if ($this->access->can($actor, 'treasury:history')) {
            $status['cash_on_hand'] = $this->report->cashOnHand();
        }

        return $this->successResponse($status, 'Treasury status retrieved successfully.');
    }

    public function show(ShowTreasuryDayRequest $request, string $date): JsonResponse
    {
        $this->authorizeDay($request, $date);

        return $this->successResponse($this->dayFor($request, $date), 'Treasury day retrieved successfully.');
    }

    public function index(IndexTreasuryDaysRequest $request): JsonResponse
    {
        abort_unless($this->access->can($this->actor($request), 'treasury:history'), 403, __('errors.insufficient_permissions'));

        return $this->successResponse(
            $this->report->history((string) $request->validated('from'), (string) $request->validated('to')),
            'Treasury days retrieved successfully.'
        );
    }

    public function close(CloseTreasuryDayRequest $request, string $date): JsonResponse
    {
        $actor = $this->actor($request);
        abort_unless($this->access->canCloseDay($actor, $date), 403, __('errors.insufficient_permissions'));

        $counted = $request->validated('counted_cash');
        $this->dayClosing->close($date, $actor, $counted !== null ? (string) $counted : null, $this->notes($request));

        return $this->successResponse($this->dayFor($request, $date), 'Treasury day closed successfully.');
    }

    public function count(CountTreasuryDayRequest $request, string $date): JsonResponse
    {
        $actor = $this->actor($request);
        abort_unless($this->access->canCountDay($actor, $date), 403, __('errors.insufficient_permissions'));

        $this->dayClosing->recordCount($date, $actor, (string) $request->validated('counted_cash'), $this->notes($request));

        return $this->successResponse($this->dayFor($request, $date), 'Cash count recorded successfully.');
    }

    public function reopen(ShowTreasuryDayRequest $request, string $date): JsonResponse
    {
        $actor = $this->actor($request);
        abort_unless($this->access->can($actor, 'treasury:reopen'), 403, __('errors.insufficient_permissions'));

        $this->dayClosing->reopen($date, $actor);

        return $this->successResponse($this->dayFor($request, $date), 'Treasury day reopened successfully.');
    }

    public function review(ReviewDifferenceRequest $request, string $date): JsonResponse
    {
        $actor = $this->actor($request);
        abort_unless($this->access->canReview($actor), 403, __('errors.insufficient_permissions'));

        $note = $request->validated('note');
        $this->reviews->reviewDay($date, $actor, is_string($note) ? $note : null);

        return $this->successResponse($this->dayFor($request, $date), 'Difference reviewed successfully.');
    }

    /**
     * Totals, expected cash and the count difference only for treasury:history; the rest count blind.
     *
     * @return array<string, mixed>
     */
    private function dayFor(Request $request, string $date): array
    {
        $day = $this->report->day($date);

        return $this->access->can($this->actor($request), 'treasury:history') ? $day : DailyTreasuryReport::withoutTotals($day);
    }

    private function authorizeDay(Request $request, string $date): void
    {
        abort_unless($this->access->canViewDay($this->actor($request), $date), 403, __('errors.insufficient_permissions'));
    }

    private function notes(CloseTreasuryDayRequest|CountTreasuryDayRequest $request): ?string
    {
        $notes = $request->validated('notes');

        return is_string($notes) ? $notes : null;
    }

    private function actor(Request $request): User
    {
        /** @var User $user */
        $user = $request->user();

        return $user;
    }
}
