<?php

namespace App\Http\Controllers\Api\V1;

use App\Billing\Actions\DeletePlannedItem;
use App\Billing\Actions\RecomputeInvoiceTotal;
use App\Billing\Actions\RepriceDoneItem;
use App\Billing\Actions\VoidInvoiceItem;
use App\Billing\Domain\InvoiceItemState;
use App\Billing\Domain\InvoiceItemStateResolver;
use App\Billing\Queries\InvoiceItemFactsReader;
use App\Billing\Queries\InvoiceItemStateSql;
use App\Http\Controllers\Controller;
use App\Http\Requests\V1\Invoice\StoreInvoiceItemRequest;
use App\Http\Requests\V1\Invoice\UpdateInvoiceItemRequest;
use App\Http\Requests\V1\InvoiceItem\RepriceDoneItemRequest;
use App\Http\Requests\V1\InvoiceItem\VoidInvoiceItemRequest;
use App\Http\Resources\V1\InvoiceItemResource;
use App\Models\Invoice;
use App\Models\InvoiceItem;
use App\Models\PatientTreatment;
use App\Models\User;
use App\Support\Billing\InvoiceFinancials;
use App\Support\Tenancy\CurrentTenant;
use Illuminate\Foundation\Auth\Access\AuthorizesRequests;
use Illuminate\Http\JsonResponse;
use Illuminate\Support\Facades\DB;
use Illuminate\Validation\ValidationException;

class InvoiceItemController extends Controller
{
    use AuthorizesRequests;

    public function __construct(
        private readonly RecomputeInvoiceTotal $recomputeInvoiceTotal,
        private readonly InvoiceItemStateSql $invoiceItemStateSql,
        private readonly InvoiceItemFactsReader $invoiceItemFactsReader,
        private readonly InvoiceItemStateResolver $invoiceItemStateResolver,
        private readonly DeletePlannedItem $deletePlannedItem,
        private readonly VoidInvoiceItem $voidInvoiceItem,
        private readonly RepriceDoneItem $repriceDoneItem,
    ) {}

    public function index(Invoice $invoice): JsonResponse
    {
        $this->authorize('viewAny', [InvoiceItem::class, $invoice]);

        $items = $invoice->items()->with(['patientTreatment.template'])->get();

        return $this->successResponse(
            InvoiceItemResource::collection($items),
            'Invoice items retrieved successfully.'
        );
    }

    public function store(StoreInvoiceItemRequest $request, Invoice $invoice): JsonResponse
    {
        $item = DB::transaction(function () use ($request, $invoice) {
            $lockedInvoice = Invoice::lockForUpdate()->find($invoice->id);
            InvoiceFinancials::assertMutable($lockedInvoice);

            $validated = $request->validated();
            if (! empty($validated['patient_treatment_id'])) {
                $treatment = PatientTreatment::with('template')
                    ->where('tenant_id', app(CurrentTenant::class)->id())
                    ->findOrFail($validated['patient_treatment_id']);

                if ((string) $treatment->patient_id !== (string) $lockedInvoice->patient_id) {
                    throw ValidationException::withMessages([
                        'patient_treatment_id' => 'The treatment does not belong to this invoice\'s patient.',
                    ]);
                }

                if (empty($validated['patient_treatment_tooth_id']) && empty($validated['appointment_id'])) {
                    $activeLineExists = InvoiceItem::query()
                        ->where('patient_treatment_id', $treatment->id)
                        ->whereNull('patient_treatment_tooth_id')
                        ->whereNull('appointment_id')
                        ->whereNull('deleted_at')
                        ->whereNull('voided_at')
                        ->exists();

                    if ($activeLineExists) {
                        throw ValidationException::withMessages([
                            'patient_treatment_id' => 'treatment_already_invoiced',
                        ]);
                    }
                }

                $validated['price'] = $treatment->total_price;
                $validated['description'] ??= $treatment->template?->name_en ?: $treatment->template?->name_ar;
            }

            $item = $lockedInvoice->items()->create($validated);

            $this->assertBillableTotalNotBelowSettled($lockedInvoice, 'invoice');

            $this->recomputeInvoiceTotal->handle($lockedInvoice);

            return $item;
        }, 3);

        return $this->successResponse(
            new InvoiceItemResource($item->load(['patientTreatment.template'])),
            'Invoice item added successfully.',
            201
        );
    }

    public function update(UpdateInvoiceItemRequest $request, Invoice $invoice, InvoiceItem $item): JsonResponse
    {
        if ($item->invoice_id !== $invoice->id) {
            return $this->errorResponse(__('billing.invoice_item_not_on_invoice'), 404);
        }

        $updatedItem = DB::transaction(function () use ($request, $invoice, $item) {
            $lockedInvoice = Invoice::lockForUpdate()->find($invoice->id);
            InvoiceFinancials::assertMutable($lockedInvoice);
            $item = $this->lockItem($lockedInvoice, $item);

            $state = $this->invoiceItemStateResolver->resolve($this->invoiceItemFactsReader->read($item));

            if (in_array($state, [InvoiceItemState::DONE, InvoiceItemState::VOIDED], true)) {
                throw ValidationException::withMessages([
                    'item' => __('billing.invoice_item_not_mutable'),
                ]);
            }

            $validated = $request->validated();
            $hasSubmittedPrice = array_key_exists('price', $validated);
            $submittedPrice = $validated['price'] ?? null;
            unset($validated['price']);

            $treatmentId = array_key_exists('patient_treatment_id', $validated)
                ? $validated['patient_treatment_id']
                : $item->patient_treatment_id;

            if (! empty($treatmentId)) {
                $treatment = PatientTreatment::where('tenant_id', app(CurrentTenant::class)->id())
                    ->findOrFail($treatmentId);

                if (array_key_exists('patient_treatment_id', $validated)
                    && (string) $treatment->patient_id !== (string) $invoice->patient_id) {
                    throw ValidationException::withMessages([
                        'patient_treatment_id' => 'The treatment does not belong to this invoice\'s patient.',
                    ]);
                }

                $validated['price'] = $treatment->total_price;
            } elseif ($hasSubmittedPrice) {
                $validated['price'] = $submittedPrice;
            }

            $item->update($validated);

            $this->assertBillableTotalNotBelowSettled($lockedInvoice, 'quantity');

            $this->recomputeInvoiceTotal->handle($lockedInvoice);

            return $item;
        }, 3);

        return $this->successResponse(
            new InvoiceItemResource($updatedItem->load(['patientTreatment.template'])),
            'Invoice item updated successfully.'
        );
    }

    public function destroy(Invoice $invoice, InvoiceItem $item): JsonResponse
    {
        if ($item->invoice_id !== $invoice->id) {
            return $this->errorResponse(__('billing.invoice_item_not_on_invoice'), 404);
        }

        $this->authorize('delete', $item);

        $actor = request()->user();
        if (! $actor instanceof User) {
            abort(401);
        }

        DB::transaction(function () use ($invoice, $item, $actor) {
            $lockedInvoice = Invoice::lockForUpdate()->find($invoice->id);
            InvoiceFinancials::assertMutable($lockedInvoice);
            $item = $this->lockItem($lockedInvoice, $item);

            if ($lockedInvoice->items()->whereNull('voided_at')->count() <= 1) {
                throw ValidationException::withMessages([
                    'item' => 'Invoice must contain at least one item.',
                ]);
            }

            $this->assertBillableTotalNotBelowSettledAfterRemovingItem($lockedInvoice, $item);

            $this->deletePlannedItem->handle($lockedInvoice, $item, $actor);
        }, 3);

        return $this->successResponse(null, 'Invoice item deleted successfully.');
    }

    public function voidItem(VoidInvoiceItemRequest $request, InvoiceItem $item): JsonResponse
    {
        $actor = $request->user();
        if (! $actor instanceof User) {
            abort(401);
        }

        $updated = DB::transaction(function () use ($request, $item, $actor) {
            $lockedInvoice = Invoice::query()->lockForUpdate()->findOrFail($item->invoice_id);

            return $this->voidInvoiceItem->handle(
                $lockedInvoice,
                $this->lockItem($lockedInvoice, $item),
                $actor,
                (string) $request->validated('reason'),
            );
        }, 3);

        return $this->successResponse(
            new InvoiceItemResource($updated->load(['patientTreatment.template'])),
            'Invoice item voided successfully.'
        );
    }

    public function repriceDone(RepriceDoneItemRequest $request, InvoiceItem $item): JsonResponse
    {
        $actor = $request->user();
        if (! $actor instanceof User) {
            abort(401);
        }

        $updated = DB::transaction(function () use ($request, $item, $actor) {
            $lockedInvoice = Invoice::query()->lockForUpdate()->findOrFail($item->invoice_id);

            return $this->repriceDoneItem->handle(
                $lockedInvoice,
                $this->lockItem($lockedInvoice, $item),
                $actor,
                (string) $request->validated('price'),
                (string) $request->validated('reason'),
            );
        }, 3);

        return $this->successResponse(
            new InvoiceItemResource($updated->load(['patientTreatment.template'])),
            'Completed line repriced successfully.'
        );
    }

    /**
     * The line as it is now, read under the invoice lock: another request may have
     * voided, repriced, deleted or moved it since the route loaded it. Invoice
     * first, then the line, the order every billing write uses.
     */
    private function lockItem(Invoice $lockedInvoice, InvoiceItem $item): InvoiceItem
    {
        return InvoiceItem::query()
            ->whereKey($item->id)
            ->where('invoice_id', $lockedInvoice->id)
            ->lockForUpdate()
            ->firstOrFail();
    }

    private function assertBillableTotalNotBelowSettled(Invoice $invoice, string $errorKey): void
    {
        $invoice->load(['payments', 'refunds']);
        $billableTotal = $this->invoiceItemStateSql->totalsForInvoice((string) $invoice->id)['total'];
        $settled = (string) InvoiceFinancials::settledAmount($invoice);

        if (bccomp($billableTotal, $settled, 2) === -1) {
            throw ValidationException::withMessages([
                $errorKey => __('billing.total_below_settled'),
            ]);
        }
    }

    private function assertBillableTotalNotBelowSettledAfterRemovingItem(Invoice $invoice, InvoiceItem $item): void
    {
        $invoice->load(['payments', 'refunds']);
        $billableTotal = $this->invoiceItemStateSql->totalsForInvoice((string) $invoice->id)['total'];
        $facts = $this->invoiceItemFactsReader->read($item);

        if ($this->invoiceItemStateResolver->billable($facts)) {
            $billableTotal = bcsub($billableTotal, bcmul((string) $item->price, (string) $item->quantity, 2), 2);
        }

        $settled = (string) InvoiceFinancials::settledAmount($invoice);

        if (bccomp($billableTotal, $settled, 2) === -1) {
            throw ValidationException::withMessages([
                'item' => __('billing.total_below_settled'),
            ]);
        }
    }
}
