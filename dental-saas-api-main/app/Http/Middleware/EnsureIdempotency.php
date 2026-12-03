<?php

namespace App\Http\Middleware;

use App\Support\Tenancy\CurrentTenant;
use Closure;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Str;
use Symfony\Component\HttpFoundation\Response;
use Throwable;

/**
 * A money create sent with an Idempotency-Key runs once per user and key; a repeat gets the
 * first response back. The key is claimed before the request runs, so a second click while the
 * first is still running gets 409. Failed requests release the key so the user can retry.
 * Requests without the header run as before.
 */
class EnsureIdempotency
{
    public const HEADER = 'Idempotency-Key';

    private const TABLE = 'idempotency_keys';

    public function __construct(private readonly CurrentTenant $currentTenant) {}

    public function handle(Request $request, Closure $next): Response
    {
        $key = $request->header(self::HEADER);

        if ($key === null || $key === '') {
            return $next($request);
        }

        if (preg_match('/^[A-Za-z0-9_-]{8,100}$/', $key) !== 1) {
            return response()->json([
                'status' => 'error',
                'message' => __('errors.idempotency_key_invalid'),
                'errors' => ['idempotency_key' => [__('errors.idempotency_key_invalid')]],
            ], 422);
        }

        $scope = [
            'tenant_id' => (string) $this->currentTenant->id(),
            'user_id' => (string) $request->user()?->getAuthIdentifier(),
            'key' => $key,
        ];
        $hash = hash('sha256', $request->method().' '.$request->path().' '.json_encode($request->all()));

        $claimed = DB::table(self::TABLE)->insertOrIgnore($scope + [
            'id' => (string) Str::orderedUuid(),
            'request_hash' => $hash,
            'created_at' => now(),
        ]) === 1;

        if (! $claimed) {
            return $this->repeat($scope, $hash);
        }

        try {
            $response = $next($request);
        } catch (Throwable $exception) {
            DB::table(self::TABLE)->where($scope)->delete();

            throw $exception;
        }

        if ($response->isSuccessful()) {
            DB::table(self::TABLE)->where($scope)->update([
                'response_status' => $response->getStatusCode(),
                'response_body' => $response->getContent(),
            ]);
        } else {
            DB::table(self::TABLE)->where($scope)->delete();
        }

        return $response;
    }

    /**
     * @param  array{tenant_id: string, user_id: string, key: string}  $scope
     */
    private function repeat(array $scope, string $hash): Response
    {
        $first = DB::table(self::TABLE)->where($scope)->first();

        if ($first !== null && $first->request_hash !== $hash) {
            return response()->json([
                'status' => 'error',
                'message' => __('errors.idempotency_key_reused'),
                'errors' => ['idempotency_key' => [__('errors.idempotency_key_reused')]],
            ], 422);
        }

        if ($first === null || $first->response_status === null) {
            return response()->json([
                'status' => 'error',
                'message' => __('errors.idempotency_in_progress'),
            ], 409);
        }

        return response((string) $first->response_body, (int) $first->response_status)
            ->header('Content-Type', 'application/json')
            ->header('Idempotent-Replayed', 'true');
    }
}
