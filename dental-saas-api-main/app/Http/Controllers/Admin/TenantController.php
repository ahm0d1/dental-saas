<?php

namespace App\Http\Controllers\Admin;

use App\Http\Controllers\Controller;
use App\Http\Resources\Admin\TenantResource;
use App\Models\Tenant;
use App\Traits\ApiResponse;
use Illuminate\Http\Request;

class TenantController extends Controller
{
    use ApiResponse;

    /**
     * Display a listing of the resource.
     */
    public function index(Request $request)
    {
        $validated = $request->validate([
            'per_page' => ['sometimes', 'integer', 'min:1', 'max:50'],
        ]);
        $perPage = (int) ($validated['per_page'] ?? 15);
        $tenants = Tenant::latest()->paginate($perPage);

        return $this->paginatedResponse(TenantResource::collection($tenants));
    }

    /**
     * Display the specified resource.
     */
    public function show(Tenant $tenant)
    {
        return $this->successResponse(new TenantResource($tenant));
    }
}
