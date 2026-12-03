<?php

namespace App\Http\Controllers\Api;

use App\Http\Controllers\Controller;
use App\Models\ClinicBookingSetting;
use App\Services\Scheduling\PublicBookingService;
use App\Support\Tenancy\TenantContext;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Carbon;
use Illuminate\Support\Str;

class PublicBookingController extends Controller
{
    public function __construct(
        private readonly PublicBookingService $portal,
    ) {}

    public function show(string $slug): JsonResponse
    {
        return $this->clinic($slug, fn ($setting): array => $this->portal->profile($setting));
    }

    public function availability(Request $request, string $slug): JsonResponse
    {
        $data = $request->validate([
            'from' => ['required', 'date'],
            'to' => ['required', 'date'],
        ]);

        return $this->clinic($slug, function ($setting) use ($data): array {
            $from = Carbon::parse($data['from']);
            $to = Carbon::parse($data['to']);

            $starts = $this->portal->calendarStarts($setting, $from, $to);

            return [
                'timezone' => $setting->timezone,
                'slots' => $starts['open'],
                'unavailable' => $this->portal->booked($setting, $from, $to),
            ];
        });
    }

    public function storeHold(Request $request, string $slug): JsonResponse
    {
        $data = $request->validate([
            'doctor_public_id' => ['required', 'uuid'],
            'start_at' => ['required', 'date'],
            'turnstile_token' => ['nullable', 'string'],
        ]);
        $session = $this->session($request);

        $payload = $this->clinic($slug, function ($setting) use ($data, $session, $request): array {
            return $this->portal->hold(
                $setting,
                hash('sha256', $session['value']),
                $data['doctor_public_id'],
                Carbon::parse($data['start_at'])->utc(),
                $request->ip() ?? '0.0.0.0',
                $data['turnstile_token'] ?? null,
            );
        });

        if (app()->runningUnitTests() && $payload->getStatusCode() === 200) {
            $body = $payload->getData(true);
            $body['data']['session'] = $session['value'];
            $payload->setData($body);
        }

        return $this->rememberSession($payload, $session);
    }

    public function destroyHold(Request $request, string $slug, string $token): JsonResponse
    {
        $session = $this->session($request);
        $payload = $this->clinic($slug, function () use ($token, $session): array {
            $this->portal->release($token, hash('sha256', $session['value']));

            return ['released' => true];
        });

        return $this->rememberSession($payload, $session);
    }

    public function storeBooking(Request $request, string $slug): JsonResponse
    {
        $data = $request->validate([
            'hold_token' => ['required', 'string', 'max:80'],
            'patient_name' => ['required', 'string', 'min:2', 'max:80'],
            'phone' => ['required', 'string', 'regex:/^01[0125]\d{8}$/'],
            'address' => ['required', 'string', 'min:3', 'max:255'],
            'age_years' => ['required', 'integer', 'min:0', 'max:120'],
            'consent' => ['required', 'boolean'],
            'website' => ['nullable', 'string', 'max:200'],
            'turnstile_token' => ['nullable', 'string'],
            'locale' => ['nullable', 'string', 'in:ar,en'],
        ]);
        $session = $this->session($request);

        $payload = $this->clinic($slug, function ($setting) use ($data, $session, $request): array {
            return $this->portal->submit(
                $setting,
                hash('sha256', $session['value']),
                $data['hold_token'],
                [
                    'name' => $data['patient_name'],
                    'phone' => $data['phone'],
                    'address' => $data['address'],
                    'age_years' => (int) $data['age_years'],
                    'consent' => (bool) $data['consent'],
                    'honeypot' => (string) ($data['website'] ?? ''),
                    'turnstile_token' => $data['turnstile_token'] ?? null,
                    'locale' => $data['locale'] ?? null,
                ],
                $request->ip() ?? '0.0.0.0',
                $request->userAgent(),
            );
        });

        return $this->rememberSession($payload, $session);
    }

    public function manage(Request $request, string $token): JsonResponse
    {
        return response()->json([
            'data' => $this->portal->manage($token, $request->ip() ?? '0.0.0.0'),
        ])->withHeaders($this->manageHeaders());
    }

    public function manageCancel(Request $request, string $token): JsonResponse
    {
        return response()->json([
            'data' => $this->portal->manageCancel($token, $request->ip() ?? '0.0.0.0'),
        ])->withHeaders($this->manageHeaders());
    }

    public function manageAvailability(Request $request, string $token): JsonResponse
    {
        $data = $request->validate([
            'from' => ['required', 'date'],
            'to' => ['required', 'date'],
        ]);

        return response()->json([
            'data' => $this->portal->manageSlots(
                $token,
                $request->ip() ?? '0.0.0.0',
                Carbon::parse($data['from']),
                Carbon::parse($data['to']),
            ),
        ])->withHeaders($this->manageHeaders());
    }

    public function manageReschedule(Request $request, string $token): JsonResponse
    {
        $data = $request->validate([
            'doctor_public_id' => ['required', 'uuid'],
            'start_at' => ['required', 'date'],
        ]);

        return response()->json([
            'data' => $this->portal->manageReschedule(
                $token,
                $request->ip() ?? '0.0.0.0',
                $data['doctor_public_id'],
                Carbon::parse($data['start_at'])->utc(),
            ),
        ])->withHeaders($this->manageHeaders());
    }

    /**
     * @param  callable(ClinicBookingSetting): mixed  $callback
     */
    private function clinic(string $slug, callable $callback): JsonResponse
    {
        $resolved = $this->portal->resolve($slug);
        if (isset($resolved['redirect'])) {
            return response()->json(['redirect_slug' => $resolved['redirect']], 409);
        }
        if (isset($resolved['missing'])) {
            return response()->json(['message' => __('errors.portal_unavailable')], 404);
        }

        $data = TenantContext::run((string) $resolved['tenant']->id, fn () => $callback($resolved['setting']));

        return response()->json(['data' => $data]);
    }

    /**
     * @param  array{value: string, fresh: bool}  $session
     */
    private function rememberSession(JsonResponse $response, array $session): JsonResponse
    {
        if (! $session['fresh']) {
            return $response;
        }

        return $response->cookie(
            'portal_session',
            $session['value'],
            60,
            '/',
            null,
            request()->isSecure(), // HTTPS-only cookie in production
            true,
            false,
            'Lax',
        );
    }

    /**
     * @return array{value: string, fresh: bool}
     */
    private function session(Request $request): array
    {
        $existing = $request->cookie('portal_session');
        if (is_string($existing) && strlen($existing) >= 16) {
            return ['value' => $existing, 'fresh' => false];
        }

        return ['value' => Str::random(32), 'fresh' => true];
    }

    /**
     * @return array<string, string>
     */
    private function manageHeaders(): array
    {
        return [
            'Cache-Control' => 'no-store',
            'Referrer-Policy' => 'no-referrer',
            'X-Robots-Tag' => 'noindex',
        ];
    }
}
