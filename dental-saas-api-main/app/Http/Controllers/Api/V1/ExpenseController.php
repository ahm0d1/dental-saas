<?php

namespace App\Http\Controllers\Api\V1;

use App\Enums\ClinicModule;
use App\Http\Controllers\Controller;
use App\Http\Requests\V1\Expense\StoreExpenseRequest;
use App\Http\Resources\V1\ExpenseResource;
use App\Models\Expense;
use App\Models\User;
use App\Services\ExpenseService;
use App\Treasury\BusinessDay;
use App\Treasury\TreasuryAccess;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;

class ExpenseController extends Controller
{
    public function __construct(
        private readonly ExpenseService $expenseService,
        private readonly TreasuryAccess $access,
        private readonly BusinessDay $businessDay,
    ) {}

    public function index(Request $request): JsonResponse
    {
        $perPage = (int) $request->query('per_page', 15);
        $perPage = min(max($perPage, 1), 50);

        $filters = $request->only(['category', 'date_from', 'date_to']);

        // Without treasury history (reception) only the current day's expenses, like the treasury day itself.
        /** @var User $user */
        $user = $request->user();
        if (! $this->seesPastDays($user)) {
            $filters['date_from'] = $filters['date_to'] = $this->businessDay->forNewEntry();
        }

        $expenses = $this->expenseService->list($filters, $perPage);

        return $this->paginatedResponse(
            ExpenseResource::collection($expenses),
            'Expenses retrieved successfully.'
        );
    }

    /**
     * A clinic without the treasury module has no treasury history to grant, so there only the owner sees past days.
     */
    private function seesPastDays(User $user): bool
    {
        if ($user->relationLoaded('tenant') && $user->tenant?->moduleEnabled(ClinicModule::TREASURY) === false) {
            return $user->isOwner();
        }

        return $this->access->can($user, 'treasury:history');
    }

    public function store(StoreExpenseRequest $request): JsonResponse
    {
        $expense = $this->expenseService->create(
            $request->validated(),
            $request->user()->id
        );

        return $this->successResponse(
            new ExpenseResource($expense->load('creator')),
            'Expense created successfully.',
            201
        );
    }

    public function destroy(Expense $expense): JsonResponse
    {
        $this->expenseService->delete($expense);

        return $this->successResponse(null, 'Expense deleted successfully.');
    }
}
