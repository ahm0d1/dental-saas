<?php

namespace App\Http\Controllers\Admin;

use App\Http\Controllers\Controller;
use App\Http\Requests\Admin\StoreSubscriptionRequest;
use App\Http\Requests\Admin\UpdateSubscriptionRequest;
use App\Http\Resources\Admin\SubscriptionResource;
use App\Models\AdminUser;
use App\Models\Subscription;
use App\Services\Admin\AdminAuditLogger;
use App\Traits\ApiResponse;
use Illuminate\Http\Request;

class SubscriptionController extends Controller
{
    use ApiResponse;

    public function __construct(private readonly AdminAuditLogger $audit) {}

    /**
     * Display a listing of the resource.
     */
    public function index(Request $request)
    {
        $query = Subscription::query();

        if ($request->filled('tenant_id')) {
            $query->where('tenant_id', $request->input('tenant_id'));
        }

        $validated = $request->validate([
            'per_page' => ['sometimes', 'integer', 'min:1', 'max:50'],
        ]);
        $perPage = (int) ($validated['per_page'] ?? 15);
        $subscriptions = $query->latest()->paginate($perPage);

        return $this->paginatedResponse(SubscriptionResource::collection($subscriptions));
    }

    /**
     * Store a newly created resource in storage.
     */
    public function store(StoreSubscriptionRequest $request)
    {
        $subscription = Subscription::create($request->validated());
        $admin = $request->user();

        if ($admin instanceof AdminUser) {
            $this->audit->logModel(
                $admin,
                'subscription.created',
                $subscription,
                'subscription',
                (string) $subscription->tenant_id,
                null,
                $this->subscriptionSnapshot($subscription),
                $request,
            );
        }

        return $this->successResponse(
            new SubscriptionResource($subscription),
            'Subscription created successfully.',
            201
        );
    }

    /**
     * Update the specified resource in storage.
     */
    public function update(UpdateSubscriptionRequest $request, Subscription $subscription)
    {
        $admin = $request->user();
        $before = $this->subscriptionSnapshot($subscription);
        $subscription->update($request->validated());

        if ($admin instanceof AdminUser) {
            $this->audit->logModel(
                $admin,
                'subscription.updated',
                $subscription,
                'subscription',
                (string) $subscription->tenant_id,
                $before,
                $this->subscriptionSnapshot($subscription->refresh()),
                $request,
            );
        }

        return $this->successResponse(
            new SubscriptionResource($subscription),
            'Subscription updated successfully.'
        );
    }

    /**
     * Mark the subscription as paid.
     */
    public function markAsPaid(Request $request, Subscription $subscription)
    {
        $admin = $request->user();
        $before = $this->subscriptionSnapshot($subscription);

        $subscription->update([
            'marked_paid_at' => now(),
            'status' => 'active',
        ]);

        if ($admin instanceof AdminUser) {
            $this->audit->logModel(
                $admin,
                'subscription.marked_paid',
                $subscription,
                'subscription',
                (string) $subscription->tenant_id,
                $before,
                $this->subscriptionSnapshot($subscription->refresh()),
                $request,
            );
        }

        return $this->successResponse(
            new SubscriptionResource($subscription),
            'Subscription marked as paid successfully.'
        );
    }

    /**
     * @return array<string, mixed>
     */
    private function subscriptionSnapshot(Subscription $subscription): array
    {
        return [
            'tenant_id' => $subscription->tenant_id,
            'plan_type' => $subscription->plan_type,
            'amount' => $subscription->amount,
            'billing_cycle' => $subscription->billing_cycle?->value,
            'status' => $subscription->status->value,
            'start_date' => $subscription->start_date->toDateString(),
            'end_date' => $subscription->end_date->toDateString(),
            'notes' => $subscription->notes,
            'marked_paid_at' => $subscription->marked_paid_at?->toIso8601String(),
        ];
    }
}
