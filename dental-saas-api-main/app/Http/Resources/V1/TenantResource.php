<?php

namespace App\Http\Resources\V1;

use App\Models\Tenant;
use Illuminate\Http\Request;
use Illuminate\Http\Resources\Json\JsonResource;

/**
 * @mixin Tenant
 */
class TenantResource extends JsonResource
{
    public function toArray(Request $request): array
    {
        return [
            'id' => $this->id,
            'name' => $this->name,
            'subdomain' => $this->subdomain,
            'locale' => $this->locale,
            'logo_url' => $this->logoPublicUrl(),
            'logo_aspect_ratio' => $this->logo_aspect_ratio,
            'logo_needs_light_bg' => $this->logo_needs_light_bg,
            'theme' => $this->theme?->value,
            'disabled_modules' => $this->disabled_modules ?? [],
            'status' => $this->status,
            'created_at' => $this->created_at,
            'updated_at' => $this->updated_at,
        ];
    }
}
