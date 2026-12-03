<?php

namespace App\Http\Controllers\Api\V1;

use App\Enums\WaitlistStatus;
use App\Http\Controllers\Controller;
use App\Http\Requests\V1\Waitlist\StoreWaitlistEntryRequest;
use App\Http\Requests\V1\Waitlist\UpdateWaitlistEntryRequest;
use App\Http\Resources\V1\WaitlistEntryResource;
use App\Models\User;
use App\Models\WaitlistEntry;
use App\Traits\ApiResponse;
use Illuminate\Database\UniqueConstraintViolationException;
use Illuminate\Foundation\Auth\Access\AuthorizesRequests;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Validation\Rule;
use Illuminate\Validation\ValidationException;

class WaitlistEntryController extends Controller
{
    use ApiResponse, AuthorizesRequests;

    private const EXPIRED = 'expired';

    private const ALL = 'all';

    public function index(Request $request): JsonResponse
    {
        $this->authorize('viewAny', WaitlistEntry::class);

        $filters = $request->validate([
            'status' => ['sometimes', Rule::in([...array_column(WaitlistStatus::cases(), 'value'), self::EXPIRED, self::ALL])],
            'doctor_id' => ['sometimes', 'uuid'],
            'date' => ['sometimes', 'date_format:Y-m-d'],
            'search' => ['sometimes', 'string', 'max:255'],
            'sort' => ['sometimes', Rule::in(['oldest', 'date_from'])],
            'per_page' => ['sometimes', 'integer', 'min:1', 'max:100'],
        ]);

        $status = $filters['status'] ?? WaitlistStatus::WAITING->value;
        $query = WaitlistEntry::query()
            ->with(['patient', 'preferredDoctor', 'treatmentTemplate']);

        // "expired" is a view of waiting entries whose date range has ended, not a stored status.
        match ($status) {
            self::EXPIRED => $query->where('status', WaitlistStatus::WAITING)->expired(),
            WaitlistStatus::WAITING->value => $query->where('status', WaitlistStatus::WAITING)->notExpired(),
            self::ALL => $query,
            default => $query->where('status', $status),
        };

        // Entries whose date range covers this day.
        if (! empty($filters['date'])) {
            $date = $filters['date'];
            $query->where('date_from', '<=', $date)
                ->where(function ($query) use ($date) {
                    $query->whereNull('date_to')->orWhere('date_to', '>=', $date);
                });
        }

        if (! empty($filters['doctor_id'])) {
            $query->where('preferred_doctor_id', $filters['doctor_id']);
        }

        if (! empty($filters['search'])) {
            $escaped = addcslashes($filters['search'], '%_\\');
            $pattern = "%{$escaped}%";
            $query->whereHas('patient', function ($patient) use ($pattern) {
                $patient->where(function ($patient) use ($pattern) {
                    $patient->where('full_name', 'ilike', $pattern)
                        ->orWhere('phone', 'ilike', $pattern);
                });
            });
        }

        // Default is first come, first served; "date_from" puts the soonest ranges first.
        if (($filters['sort'] ?? 'oldest') === 'date_from') {
            $query->orderBy('date_from');
        }
        $query->orderBy('created_at')->orderBy('id');

        $perPage = (int) ($filters['per_page'] ?? 15);
        $entries = $query->paginate($perPage);

        return $this->paginatedResponse(WaitlistEntryResource::collection($entries));
    }

    public function store(StoreWaitlistEntryRequest $request): JsonResponse
    {
        $this->authorize('create', WaitlistEntry::class);

        /** @var User $actor */
        $actor = $request->user();
        $data = $request->validated();
        $data['created_by'] = $actor->id;
        $data['status'] = WaitlistStatus::WAITING;

        try {
            $entry = WaitlistEntry::create($data);
        } catch (UniqueConstraintViolationException) {
            // Two requests added the same patient at once; the partial unique index caught it.
            throw ValidationException::withMessages([
                'patient_id' => [__('waitlist.patient_already_waiting')],
            ]);
        }
        $entry->load(['patient', 'preferredDoctor', 'treatmentTemplate']);

        return $this->successResponse(
            new WaitlistEntryResource($entry),
            'Waitlist entry created.',
            201
        );
    }

    public function update(UpdateWaitlistEntryRequest $request, WaitlistEntry $entry): JsonResponse
    {
        $this->authorize('update', $entry);

        if ($entry->status !== WaitlistStatus::WAITING) {
            throw ValidationException::withMessages([
                'status' => ['Only a waiting entry can be updated.'],
            ]);
        }

        $entry->update($request->validated());
        $entry->load(['patient', 'preferredDoctor', 'treatmentTemplate']);

        return $this->successResponse(
            new WaitlistEntryResource($entry),
            'Waitlist entry updated.'
        );
    }

    public function destroy(WaitlistEntry $entry): JsonResponse
    {
        $this->authorize('delete', $entry);

        if ($entry->status === WaitlistStatus::BOOKED) {
            throw ValidationException::withMessages([
                'status' => ['A booked entry cannot be removed.'],
            ]);
        }

        $entry->update(['status' => WaitlistStatus::REMOVED]);
        $entry->load(['patient', 'preferredDoctor', 'treatmentTemplate']);

        return $this->successResponse(
            new WaitlistEntryResource($entry),
            'Waitlist entry removed.'
        );
    }
}
