<?php

namespace App\Http\Controllers\Admin;

use App\Http\Controllers\Controller;
use App\Http\Requests\Admin\UpdatePrescriptionTemplateRequest;
use App\Models\AdminUser;
use App\Models\Tenant;
use App\Services\Admin\AdminAuditLogger;
use App\Services\PrescriptionService;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\UploadedFile;

class PrescriptionTemplateController extends Controller
{
    public function __construct(
        private readonly PrescriptionService $prescriptions,
        private readonly AdminAuditLogger $audit,
    ) {}

    public function show(Tenant $tenant): JsonResponse
    {
        return $this->successResponse($this->prescriptions->letterhead($tenant));
    }

    public function update(UpdatePrescriptionTemplateRequest $request, Tenant $tenant): JsonResponse
    {
        $file = $request->file('letterhead');
        $layout = $request->validated('layout');

        if (! is_array($layout)) {
            abort(422, 'A letterhead image and layout are required.');
        }

        $beforePath = $tenant->prescription_letterhead_path;
        $updated = $this->prescriptions->updateLetterhead($tenant, $file instanceof UploadedFile ? $file : null, $layout);
        $admin = $request->user();

        if ($admin instanceof AdminUser) {
            $tenant->refresh();
            $this->audit->logModel(
                $admin,
                'letterhead.updated',
                $tenant,
                'clinic',
                (string) $tenant->id,
                ['prescription_letterhead_path' => $beforePath],
                ['prescription_letterhead_path' => $tenant->prescription_letterhead_path],
                $request,
            );
        }

        return $this->successResponse(
            $updated,
            'Prescription template updated successfully.'
        );
    }
}
