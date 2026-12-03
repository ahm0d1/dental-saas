<?php

namespace App\Http\Controllers\Api\V1;

use App\Http\Controllers\Controller;
use App\Http\Requests\V1\Clinic\UpdateClinicBrandingRequest;
use App\Http\Requests\V1\Clinic\UpdateClinicLogoRequest;
use App\Http\Requests\V1\Clinic\UpdateClinicThemeRequest;
use App\Http\Resources\V1\TenantResource;
use App\Models\Tenant;
use App\Support\Tenancy\CurrentTenant;
use Illuminate\Http\JsonResponse;
use Illuminate\Support\Facades\Storage;

class ClinicBrandingController extends Controller
{
    public function updateLogo(UpdateClinicLogoRequest $request): JsonResponse
    {
        $tenant = Tenant::query()->findOrFail(app(CurrentTenant::class)->id());

        $file = $request->file('logo');
        $extension = $request->logoStorageExtension();
        $relativeDir = "tenant-logos/{$tenant->id}";
        $filename = "logo.{$extension}";
        $relativePath = "{$relativeDir}/{$filename}";

        // Stored on this server (storage/app/public), never inside the public dir:
        // nginx serves it from the shared storage volume at /storage/...
        $disk = Storage::disk('public');
        $disk->makeDirectory($relativeDir);
        abort_unless($disk->put($relativePath, fopen($file->getRealPath(), 'r')) !== false, 500, 'Could not store the clinic logo.');

        foreach ($disk->files($relativeDir) as $stored) {
            if ($stored !== $relativePath && str_starts_with(basename($stored), 'logo.')) {
                $disk->delete($stored);
            }
        }

        $aspectRatio = null;
        $size = @getimagesize($disk->path($relativePath));
        if ($size !== false && $size[1] > 0) {
            $aspectRatio = round($size[0] / $size[1], 3);
        }

        $tenant->update([
            'logo_path' => $relativePath,
            'logo_aspect_ratio' => $aspectRatio,
        ]);

        return $this->successResponse([
            'tenant' => new TenantResource($tenant->fresh()),
        ], 'Clinic logo updated successfully.');
    }

    public function updateBranding(UpdateClinicBrandingRequest $request): JsonResponse
    {
        $tenant = Tenant::query()->findOrFail(app(CurrentTenant::class)->id());
        $tenant->update([
            'logo_needs_light_bg' => $request->validated('logo_needs_light_bg'),
        ]);

        return $this->successResponse([
            'tenant' => new TenantResource($tenant->fresh()),
        ], 'Clinic branding updated successfully.');
    }

    public function updateTheme(UpdateClinicThemeRequest $request): JsonResponse
    {
        $tenant = Tenant::query()->findOrFail(app(CurrentTenant::class)->id());
        $tenant->update([
            'theme' => $request->validated('theme'),
        ]);

        return $this->successResponse([
            'tenant' => new TenantResource($tenant->fresh()),
        ], 'Clinic theme updated successfully.');
    }
}
