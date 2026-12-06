<?php

namespace App\Services\Whatsapp;

use App\Support\Phone\EgyptMobile;
use Illuminate\Http\Client\ConnectionException;
use Illuminate\Http\Client\Response;
use Illuminate\Support\Facades\Http;
use Illuminate\Support\Facades\Log;

class WahaClient
{
    /**
     * What WAHA posts back to us: session state, delivery receipts and the chat
     * messages the clinic inbox shows. `message` only covers what the clinic
     * receives; `message.any` also carries what staff send from the phone itself.
     */
    public const WEBHOOK_EVENTS = ['session.status', 'message.ack', 'message', 'message.any'];

    public function configured(): bool
    {
        return $this->baseUrl() !== '' && $this->apiKey() !== '';
    }

    /**
     * @return array{id: ?string} id is the short WhatsApp message id (see shortMessageId)
     */
    public function sendText(string $session, string $chatId, string $text): array
    {
        $response = $this->send('post', '/api/sendText', [
            'session' => $session,
            'chatId' => $chatId,
            'text' => $text,
        ], []);
        // A server error may come after WhatsApp already took the message, so it is
        // never retried automatically (staff can resend). 429 means it was not sent.
        if ($response->serverError()) {
            throw new WahaException('WAHA returned HTTP '.$response->status().' while sending.', false, true);
        }
        $this->assertOk($response);

        $id = $response->json('id');
        if (is_array($id)) {
            $id = $id['_serialized'] ?? $id['id'] ?? null;
        }
        if (! is_string($id) || $id === '') {
            $id = $response->json('key.id');
        }

        return ['id' => self::shortMessageId(is_string($id) ? $id : null)];
    }

    /**
     * Engines report the same message as "3EB0..." or "true_2010...@c.us_3EB0...".
     * Both sendText and message.ack are stored and matched by the last part.
     */
    public static function shortMessageId(?string $id): ?string
    {
        if ($id === null || trim($id) === '') {
            return null;
        }
        $position = strrpos($id, '_');

        return $position === false ? $id : (substr($id, $position + 1) ?: null);
    }

    /**
     * @return array{status: string, phone_e164: ?string}
     */
    public function session(string $session): array
    {
        return $this->findSession($session)
            ?? throw new WahaException('WAHA session not found.', false, false);
    }

    /**
     * @return array{status: string, phone_e164: ?string}|null null when WAHA has no such session
     */
    public function findSession(string $session): ?array
    {
        $response = $this->send('get', '/api/sessions/'.rawurlencode($session), null, []);
        if ($response->status() === 404) {
            return null;
        }
        $this->assertOk($response);
        $me = $response->json('me.id') ?? $response->json('me.id._serialized');

        return [
            'status' => $this->mapStatus((string) $response->json('status', 'UNKNOWN')),
            'phone_e164' => $this->phoneFromChatId(is_string($me) ? $me : null),
        ];
    }

    /**
     * Connect or reconnect: creates the session if WAHA has none, starts it again
     * (with the current webhook) when it is stopped or failed, and leaves a session
     * that is starting, waiting for a QR scan or working as it is.
     *
     * @return array{status: string, phone_e164: ?string}
     */
    public function ensureSession(string $session): array
    {
        $webhookUrl = $this->webhookUrl();
        $existing = $this->findSession($session);
        if ($existing === null) {
            return $this->createSession($session, $webhookUrl);
        }

        if (! in_array($existing['status'], ['stopped', 'failed', 'unknown'], true)) {
            return $existing;
        }

        $path = '/api/sessions/'.rawurlencode($session);
        $this->request('put', $path, [
            'name' => $session,
            'config' => ['webhooks' => [$this->webhook($webhookUrl)]],
        ]);
        $this->request('post', $path.'/start');

        return ['status' => 'starting', 'phone_e164' => $existing['phone_e164']];
    }

    /**
     * @return array{status: string, phone_e164: ?string}
     */
    private function createSession(string $session, string $webhookUrl): array
    {
        $webhook = $this->webhook($webhookUrl);

        $response = $this->request('post', '/api/sessions', [
            'name' => $session,
            'start' => true,
            'config' => [
                'webhooks' => [$webhook],
            ],
        ]);

        return [
            'status' => $this->mapStatus((string) $response->json('status', 'STARTING')),
            'phone_e164' => null,
        ];
    }

    public function logout(string $session): void
    {
        $this->request('post', '/api/sessions/'.rawurlencode($session).'/logout');
    }

    /**
     * Points this session's webhook at us with every event we handle, adding the
     * incoming `message` event to a session created before the inbox existed.
     * WAHA restarts the session; the linked number stays connected (no QR).
     *
     * @return array{status: string, phone_e164: ?string}
     */
    public function subscribeMessages(string $session): array
    {
        $path = '/api/sessions/'.rawurlencode($session);
        $this->request('put', $path, [
            'name' => $session,
            'config' => ['webhooks' => [$this->webhook($this->webhookUrl())]],
        ]);

        try {
            $existing = $this->findSession($session);
        } catch (WahaException) {
            $existing = null;
        }

        if ($existing === null || in_array($existing['status'], ['stopped', 'failed', 'unknown'], true)) {
            try {
                $this->request('post', $path.'/start');
            } catch (WahaException) {
                // Already starting: the status webhook reports the outcome.
            }

            return ['status' => 'starting', 'phone_e164' => $existing['phone_e164'] ?? null];
        }

        return $existing;
    }

    /**
     * True/false when WAHA reports this session's webhook events, null when it cannot be read.
     */
    public function hasMessageEvent(string $session): ?bool
    {
        try {
            $response = $this->send('get', '/api/sessions/'.rawurlencode($session), null, []);
        } catch (WahaException) {
            return null;
        }

        if ($response->failed()) {
            return null;
        }

        $events = $response->json('config.webhooks.0.events') ?? $response->json('config.webhooks.events');
        if (! is_array($events)) {
            return null;
        }

        // `message.any` also covers messages sent from the phone, so treat it as complete.
        return in_array('message.any', $events, true) || in_array('message', $events, true);
    }

    public function qrImage(string $session): string
    {
        $response = $this->send('get', '/api/'.rawurlencode($session).'/auth/qr', null, [
            'Accept' => 'image/png, application/json',
        ]);
        $type = strtolower((string) $response->header('Content-Type'));
        if (str_contains($type, 'image/')) {
            return 'data:'.$type.';base64,'.base64_encode($response->body());
        }

        $data = $response->json('data');
        if (is_string($data) && $data !== '') {
            $mime = (string) ($response->json('mimetype') ?: 'image/png');

            return 'data:'.$mime.';base64,'.$data;
        }

        throw new WahaException('WAHA did not return a QR image.', false, false);
    }

    /**
     * Where WAHA posts status changes and receipts. WAHA_WEBHOOK_URL wins; otherwise
     * it is built from APP_URL, which must then be the public production URL.
     */
    public function webhookUrl(): string
    {
        $configured = trim((string) config('services.waha.webhook_url'));

        return $configured !== '' ? $configured : url('/api/v1/webhooks/waha');
    }

    /**
     * @return array{url: string, events: list<string>, hmac?: array{key: string}}
     */
    private function webhook(string $webhookUrl): array
    {
        $webhook = [
            'url' => $webhookUrl,
            'events' => self::WEBHOOK_EVENTS,
        ];
        $secret = (string) config('services.waha.webhook_secret');
        if ($secret !== '') {
            $webhook['hmac'] = ['key' => $secret];
        }

        return $webhook;
    }

    /**
     * @param  array<string, mixed>|null  $body
     * @param  array<string, string>  $headers
     */
    private function request(string $method, string $path, ?array $body = null, array $headers = []): Response
    {
        $response = $this->send($method, $path, $body, $headers);
        $this->assertOk($response);

        return $response;
    }

    private function assertOk(Response $response): void
    {
        if ($response->serverError() || $response->status() === 429) {
            throw new WahaException('WAHA returned HTTP '.$response->status().'.', true, false);
        }
        if ($response->failed()) {
            throw new WahaException('WAHA rejected the request (HTTP '.$response->status().').', false, false);
        }
    }

    /**
     * @param  array<string, mixed>|null  $body
     * @param  array<string, string>  $headers
     */
    private function send(string $method, string $path, ?array $body, array $headers): Response
    {
        if (! $this->configured()) {
            throw new WahaException('WAHA is not configured.', false, false);
        }

        try {
            $pending = Http::withHeaders(array_merge([
                'X-Api-Key' => $this->apiKey(),
                'Accept' => 'application/json',
            ], $headers))
                ->timeout((int) config('services.waha.timeout', 20))
                ->acceptJson();

            $response = $body === null
                ? $pending->send(strtoupper($method), $this->baseUrl().$path)
                : $pending->send(strtoupper($method), $this->baseUrl().$path, ['json' => $body]);
        } catch (ConnectionException $exception) {
            $ambiguous = str_contains(strtolower($exception->getMessage()), 'timed out')
                || str_contains($exception->getMessage(), 'cURL error 28');
            Log::warning('WAHA connection failed', ['path' => $path, 'ambiguous' => $ambiguous]);

            throw new WahaException('WAHA connection failed.', ! $ambiguous, $ambiguous, $exception);
        }

        return $response;
    }

    private function mapStatus(string $status): string
    {
        return match (strtoupper($status)) {
            'WORKING' => 'working',
            'SCAN_QR_CODE' => 'scan_qr',
            'STARTING' => 'starting',
            'FAILED' => 'failed',
            'STOPPED' => 'stopped',
            default => 'unknown',
        };
    }

    private function phoneFromChatId(?string $chatId): ?string
    {
        if ($chatId === null) {
            return null;
        }

        $digits = preg_replace('/\D+/', '', explode('@', $chatId)[0]);

        return EgyptMobile::tryNormalize(is_string($digits) ? $digits : null);
    }

    private function baseUrl(): string
    {
        return rtrim((string) config('services.waha.base_url'), '/');
    }

    private function apiKey(): string
    {
        return (string) config('services.waha.key');
    }
}
