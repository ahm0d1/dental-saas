<?php

namespace App\Services\Scheduling;

use Illuminate\Http\Client\ConnectionException;
use Illuminate\Support\Facades\Http;
use Illuminate\Support\Facades\Log;
use Illuminate\Validation\ValidationException;

/**
 * Cloudflare Turnstile. Missing credentials fail closed.
 * The documented dummy secrets are accepted only so tests and local
 * development do not call Cloudflare.
 */
class TurnstileVerifier
{
    public const PASS_SITE_KEY = '1x00000000000000000000AA';

    public const PASS_SECRET = '1x0000000000000000000000000000000AA';

    public const FAIL_SECRET = '2x0000000000000000000000000000000AA';

    public function siteKey(): ?string
    {
        if (app()->environment('local')) {
            return self::PASS_SITE_KEY;
        }

        $key = config('services.turnstile.site_key');

        return is_string($key) && $key !== '' ? $key : null;
    }

    public function assertValid(?string $token, string $ip): void
    {
        if (! is_string($token) || $token === '') {
            $this->fail();
        }

        // The production widget is bound to the live hostname and rejects localhost.
        if (app()->environment('local')) {
            return;
        }

        $secret = (string) config('services.turnstile.secret');
        if ($secret === '') {
            $this->fail();
        }

        if ($secret === self::FAIL_SECRET) {
            $this->fail();
        }

        // The always-pass test secret is for tests only. Left in a real .env it
        // would let bots through, so it fails closed there.
        if ($secret === self::PASS_SECRET) {
            if (app()->environment('testing')) {
                return;
            }
            Log::error('Turnstile is configured with the test secret; refusing public bookings.');
            $this->fail();
        }

        try {
            $response = Http::asForm()
                ->timeout(5)
                ->post('https://challenges.cloudflare.com/turnstile/v0/siteverify', [
                    'secret' => $secret,
                    'response' => $token,
                    'remoteip' => $ip,
                ]);
        } catch (ConnectionException) {
            Log::warning('Turnstile siteverify unreachable.');
            $this->fail();
        }

        if (! $response->ok() || $response->json('success') !== true) {
            $codes = $response->json('error-codes');
            Log::warning('Turnstile siteverify failed.', [
                'status' => $response->status(),
                'error_codes' => is_array($codes) ? $codes : [],
                'hostname' => $response->json('hostname'),
            ]);
            $this->fail();
        }
    }

    private function fail(): never
    {
        throw ValidationException::withMessages([
            'turnstile_token' => [__('errors.portal_turnstile')],
        ]);
    }
}
