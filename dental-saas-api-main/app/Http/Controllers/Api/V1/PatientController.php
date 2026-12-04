<?php

namespace App\Http\Controllers\Api\V1;

use App\Http\Controllers\Controller;
use App\Http\Requests\V1\Patient\StorePatientRequest;
use App\Http\Requests\V1\Patient\UpdatePatientRequest;
use App\Http\Resources\V1\PatientResource;
use App\Models\Patient;
use App\Traits\ApiResponse;
use Illuminate\Foundation\Auth\Access\AuthorizesRequests;
use Illuminate\Http\Request;
use Illuminate\Routing\Controllers\HasMiddleware;
use Illuminate\Routing\Controllers\Middleware;

class PatientController extends Controller implements HasMiddleware
{
    use ApiResponse, AuthorizesRequests;

    public static function middleware(): array
    {
        return [
            new Middleware('role:owner', only: ['destroy']),
        ];
    }

    /**
     * Display a listing of the resource.
     */
    public function index(Request $request)
    {
        $this->authorize('viewAny', Patient::class);

        $query = Patient::query();

        $search = $request->input('search');

        if ($search) {
            $escapedSearch = addcslashes($search, '%_\\');

            $pattern = "%{$escapedSearch}%";

            $query->where(function ($q) use ($pattern) {
                $q->where('full_name', 'ilike', $pattern)
                    ->orWhere('phone', 'ilike', $pattern);
            });
        }

        $perPage = min((int) $request->input('per_page', 15), 100);
        $patients = $query->latest()->paginate($perPage);

        return $this->paginatedResponse(PatientResource::collection($patients));
    }

    /**
     * Addresses already used in this clinic, most used first, for the address field suggestions.
     */
    public function addressSuggestions()
    {
        $this->authorize('viewAny', Patient::class);

        $addresses = Patient::query()
            ->whereNotNull('address')
            ->where('address', '<>', '')
            ->groupBy('address')
            ->orderByRaw('COUNT(*) DESC')
            ->orderBy('address')
            ->limit(50)
            ->pluck('address');

        return $this->successResponse($addresses);
    }

    /**
     * Store a newly created resource in storage.
     */
    public function store(StorePatientRequest $request)
    {
        $this->authorize('create', Patient::class);

        $patient = Patient::create($request->safe()->except('whatsapp_opt_out'));
        $this->recordWhatsappChoice($request, $patient);
        $this->flagSharedPhone($patient);

        return $this->successResponse(
            new PatientResource($patient),
            'Patient created successfully.',
            201
        );
    }

    /**
     * Display the specified resource.
     */
    public function show(Patient $patient)
    {
        $this->authorize('view', $patient);

        return $this->successResponse(new PatientResource($patient));
    }

    /**
     * Update the specified resource in storage.
     */
    public function update(UpdatePatientRequest $request, Patient $patient)
    {
        $this->authorize('update', $patient);

        $patient->update($request->safe()->except('whatsapp_opt_out'));
        $this->recordWhatsappChoice($request, $patient);
        $this->flagSharedPhone($patient);

        return $this->successResponse(
            new PatientResource($patient),
            'Patient updated successfully.'
        );
    }

    /**
     * Remove the specified resource from storage.
     */
    public function destroy(Patient $patient)
    {
        $this->authorize('delete', $patient);

        if (
            $patient->appointments()->exists()
            || $patient->toothRecords()->exists()
            || $patient->xrayAttachments()->exists()
            || $patient->invoices()->withTrashed()->exists()
            || $patient->labWorks()->exists()
        ) {
            return $this->errorResponse(
                __('errors.patient_cannot_delete_with_records'),
                422
            );
        }

        $patient->delete();

        return $this->successResponse(null, 'Patient deleted successfully.');
    }

    private function flagSharedPhone(Patient $patient): void
    {
        if ($patient->phone === null || $patient->phone === '') {
            return;
        }

        $shared = Patient::query()
            ->where('phone', $patient->phone)
            ->whereKeyNot($patient->id)
            ->exists();

        if ($shared) {
            $patient->setAttribute('phone_warning', __('errors.phone_shared'));
        }
    }

    private function recordWhatsappChoice(Request $request, Patient $patient): void
    {
        if ($request->has('whatsapp_opt_out')) {
            $patient->setWhatsappOptOut($request->boolean('whatsapp_opt_out'), $request->user()?->id);
        }
    }
}
