<?php

namespace App\Http\Resources\V1;

use App\Models\WhatsappMessage;
use Illuminate\Http\Request;

/**
 * Appointment show payload. List and write responses stay on AppointmentResource
 * so visit billing is only loaded when a single appointment is opened.
 */
class AppointmentDetailResource extends AppointmentResource
{
    /**
     * @param  array{
     *     invoice_id: string,
     *     total_amount: float,
     *     remaining_amount: float,
     *     paid_amount: float,
     *     status: string
     * }|null  $visitBilling
     */
    public function __construct($resource, private readonly ?array $visitBilling)
    {
        parent::__construct($resource);
    }

    public function toArray(Request $request): array
    {
        return [
            ...parent::toArray($request),
            'visit_billing' => $this->visitBilling,
            'whatsapp' => $this->whenLoaded('whatsappMessages', fn () => $this->whatsappMessages->map(fn (WhatsappMessage $message): array => [
                'id' => $message->id,
                'type' => $message->type,
                'status' => $message->status,
                'skip_reason' => $message->skip_reason,
            ])->values()->all()),
        ];
    }
}
