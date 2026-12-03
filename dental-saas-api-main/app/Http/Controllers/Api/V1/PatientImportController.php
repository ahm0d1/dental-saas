<?php

namespace App\Http\Controllers\Api\V1;

use App\Http\Controllers\Controller;
use App\Import\ImportFailure;
use App\Import\Patients\PatientImportService;
use App\Models\Patient;
use App\Models\User;
use Illuminate\Foundation\Auth\Access\AuthorizesRequests;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Symfony\Component\HttpFoundation\Response;

class PatientImportController extends Controller
{
    use AuthorizesRequests;

    public function __construct(private readonly PatientImportService $imports) {}

    public function template(): Response
    {
        $this->authorize('create', Patient::class);

        return $this->spreadsheet($this->imports->template(), 'patients-template.xlsx');
    }

    public function preview(Request $request): JsonResponse
    {
        $this->authorize('create', Patient::class);

        return $this->respond(fn () => $this->imports->preview($request, $this->user($request)));
    }

    public function reinterpret(Request $request, string $job): JsonResponse
    {
        $this->authorize('create', Patient::class);

        return $this->respond(fn () => $this->imports->reinterpret($request, $this->user($request), $job));
    }

    public function confirm(Request $request, string $job): JsonResponse
    {
        $this->authorize('create', Patient::class);

        return $this->respond(fn () => $this->imports->confirm($this->user($request), $job));
    }

    public function destroy(Request $request, string $job): JsonResponse
    {
        $this->authorize('create', Patient::class);

        return $this->respond(function () use ($request, $job) {
            $this->imports->cancel($this->user($request), $job);

            return ['cancelled' => true];
        });
    }

    public function errors(Request $request, string $job): Response
    {
        $this->authorize('create', Patient::class);

        try {
            $bytes = $this->imports->errorReport($this->user($request), $job);
        } catch (ImportFailure $failure) {
            return $this->errorResponse($this->imports->message($failure), $failure->status);
        }

        return $this->spreadsheet($bytes, 'patient-import-errors.xlsx');
    }

    /**
     * @param  \Closure(): array<string, mixed>  $callback
     */
    private function respond(\Closure $callback): JsonResponse
    {
        try {
            return $this->successResponse($callback());
        } catch (ImportFailure $failure) {
            return $this->errorResponse($this->imports->message($failure), $failure->status);
        }
    }

    private function user(Request $request): User
    {
        $user = $request->user();

        if (! $user instanceof User) {
            abort(401);
        }

        return $user;
    }

    private function spreadsheet(string $bytes, string $filename): Response
    {
        return response($bytes, 200, [
            'Content-Type' => 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
            'Content-Disposition' => 'attachment; filename="'.$filename.'"',
            'X-Content-Type-Options' => 'nosniff',
            'Cache-Control' => 'no-store',
        ]);
    }
}
