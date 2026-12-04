<?php

namespace App\Http\Controllers\Api\V1;

use App\Enums\AppointmentStatus;
use App\Enums\AppointmentType;
use App\Http\Controllers\Controller;
use App\Http\Resources\V1\AppointmentResource;
use App\Models\Appointment;
use App\Models\RescheduleRequest;
use App\Models\StaffNotification;
use App\Services\Scheduling\BookingLifecycleService;
use App\Services\Scheduling\PhoneDayBookingLimit;
use App\Traits\ApiResponse;
use Illuminate\Foundation\Auth\Access\AuthorizesRequests;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Validation\Rule;

class BookingRequestController extends Controller
{
    use ApiResponse, AuthorizesRequests;

    public function __construct(
        private readonly BookingLifecycleService $bookings,
    ) {}

    public function index(): JsonResponse
    {
        $this->authorize('viewAny', Appointment::class);

        $pending = Appointment::query()
            ->with(['patient', 'doctor'])
            ->where('status', AppointmentStatus::PENDING_CONFIRMATION)
            ->orderBy('pending_expires_at')
            ->get();

        // One query for every request, not one per request.
        $requestsOnDay = app(PhoneDayBookingLimit::class)->requestsOnDayFor($pending);
        $pending->each(function (Appointment $appointment) use ($requestsOnDay): void {
            $appointment->setAttribute('phone_requests_today', $requestsOnDay[$appointment->id] ?? 0);
        });

        $reschedules = RescheduleRequest::query()
            ->with(['appointment.patient', 'appointment.doctor'])
            ->where('status', 'pending')
            ->orderBy('expires_at')
            ->get()
            ->map(fn (RescheduleRequest $request): array => [
                'id' => $request->id,
                'appointment_id' => $request->appointment_id,
                'patient_name' => $request->appointment?->patient?->full_name
                    ?: $request->appointment?->submitted_name,
                'doctor_id' => $request->doctor_id,
                'current_start' => $request->appointment?->scheduled_at->toIso8601String(),
                'proposed_start' => $request->starts_at->toIso8601String(),
                'expires_at' => $request->expires_at->toIso8601String(),
            ]);

        return $this->successResponse([
            'pending' => AppointmentResource::collection($pending),
            'reschedules' => $reschedules,
            'unread_notifications' => StaffNotification::query()->whereNull('read_at')->count(),
        ]);
    }

    public function alerts(): JsonResponse
    {
        $this->authorize('viewAny', Appointment::class);

        $pending = Appointment::query()->where('status', AppointmentStatus::PENDING_CONFIRMATION)->count();
        $reschedules = RescheduleRequest::query()->where('status', 'pending')->count();
        $items = StaffNotification::query()
            ->latest('created_at')
            ->limit(20)
            ->get()
            ->map(fn (StaffNotification $row): array => [
                'id' => $row->id,
                'type' => $row->type,
                'body' => $row->body,
                'read_at' => $row->read_at?->toIso8601String(),
                'created_at' => $row->created_at?->toIso8601String(),
            ])
            ->values();

        return $this->successResponse([
            'pending_requests' => $pending + $reschedules,
            'unread' => StaffNotification::query()->whereNull('read_at')->count(),
            'items' => $items,
        ]);
    }

    public function markAlertsRead(): JsonResponse
    {
        $this->authorize('viewAny', Appointment::class);
        StaffNotification::query()->whereNull('read_at')->update(['read_at' => now()]);

        return $this->successResponse(['read' => true]);
    }

    public function confirm(Request $request, Appointment $appointment): JsonResponse
    {
        $this->authorize('update', $appointment);
        $data = $request->validate([
            'patient_id' => ['nullable', 'uuid'],
            'create_new' => ['sometimes', 'boolean'],
            'appointment_type' => ['required', Rule::enum(AppointmentType::class)],
        ]);

        $result = $this->bookings->confirm(
            $appointment,
            $request->user(),
            $data['patient_id'] ?? null,
            (bool) ($data['create_new'] ?? false),
            $data['appointment_type'],
        );

        if (is_array($result)) {
            return response()->json([
                'status' => 'chooser',
                'message' => 'Choose the patient for this phone number.',
                'candidates' => $result,
            ], 409);
        }

        return $this->successResponse(new AppointmentResource($result->load(['patient', 'doctor'])));
    }

    public function cancel(Request $request, Appointment $appointment): JsonResponse
    {
        $this->authorize('update', $appointment);
        $data = $request->validate([
            'reason' => ['nullable', 'string', 'max:500'],
        ]);

        $updated = $this->bookings->cancel($appointment, $request->user(), 'staff', $data['reason'] ?? null);

        return $this->successResponse(new AppointmentResource($updated->load(['patient', 'doctor'])));
    }

    public function approve(Request $request, RescheduleRequest $rescheduleRequest): JsonResponse
    {
        $this->authorize('update', $rescheduleRequest->appointment);
        $appointment = $this->bookings->approveReschedule($rescheduleRequest, $request->user());

        return $this->successResponse(new AppointmentResource($appointment->load(['patient', 'doctor'])));
    }

    public function reissue(Request $request, Appointment $appointment): JsonResponse
    {
        $this->authorize('update', $appointment);
        $issued = $this->bookings->reissueManageToken($appointment);

        return $this->successResponse([
            'manage_path' => '/manage/'.$issued['token'],
            'expires_at' => $issued['expires_at']->toIso8601String(),
        ]);
    }

    public function reject(Request $request, RescheduleRequest $rescheduleRequest): JsonResponse
    {
        $this->authorize('update', $rescheduleRequest->appointment);
        $updated = $this->bookings->rejectReschedule($rescheduleRequest, $request->user());

        return $this->successResponse([
            'id' => $updated->id,
            'status' => $updated->status,
        ]);
    }
}
