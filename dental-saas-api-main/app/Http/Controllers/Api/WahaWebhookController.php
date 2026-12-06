<?php

namespace App\Http\Controllers\Api;

use App\Http\Controllers\Controller;
use App\Models\WhatsappAccount;
use App\Models\WhatsappInboxMessage;
use App\Models\WhatsappMessage;
use App\Services\Whatsapp\WahaClient;
use App\Services\Whatsapp\WhatsappInboxService;
use App\Services\Whatsapp\WhatsappSessionTracker;
use App\Support\Phone\EgyptMobile;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\Log;

class WahaWebhookController extends Controller
{
    public function __construct(
        private readonly WhatsappSessionTracker $sessions,
        private readonly WhatsappInboxService $inbox,
    ) {}

    public function __invoke(Request $request): JsonResponse
    {
        $secret = (string) config('services.waha.webhook_secret');
        $raw = $request->getContent();
        $expected = $secret === '' ? '' : hash_hmac('sha512', $raw, $secret);
        $hmac = (string) $request->header('X-Webhook-Hmac', $request->header('X-Webhook-Hmac-Sha512', ''));
        $token = (string) $request->header('X-Webhook-Token', '');
        $valid = $secret !== '' && (
            ($hmac !== '' && hash_equals($expected, $hmac))
            || ($token !== '' && hash_equals($secret, $token))
        );
        if (! $valid) {
            return response()->json(['message' => 'Unauthorized.'], 401);
        }

        $event = (string) $request->input('event', '');
        $session = (string) $request->input('session', '');
        $account = $session === '' ? null : WhatsappAccount::query()->where('session_name', $session)->first();
        if ($account === null) {
            return response()->json(['received' => true]);
        }

        if ($event === 'session.status') {
            $status = match (strtoupper((string) $request->input('payload.status', ''))) {
                'WORKING' => 'working',
                'SCAN_QR_CODE' => 'scan_qr',
                'STARTING' => 'starting',
                'FAILED' => 'failed',
                'STOPPED' => 'stopped',
                default => null,
            };
            $me = $request->input('me.id') ?? $request->input('payload.me.id');
            $phone = EgyptMobile::tryNormalize(is_string($me) ? explode('@', $me)[0] : null);
            $this->sessions->record($account, $status ?? $account->status, $phone);
        }

        if ($event === 'message.ack') {
            $this->acknowledge($request, (string) $account->tenant_id);
        }

        // `message` is incoming only; `message.any` also carries what staff send
        // from the phone itself. Both feed the clinic inbox, deduplicated by message id.
        if ($event === 'message' || $event === 'message.any') {
            $payload = $request->input('payload');
            $this->inbox->recordIncoming($session, is_array($payload) ? $payload : []);
        }

        Log::info('WAHA webhook accepted', ['event' => $event, 'session' => $session]);

        return response()->json(['received' => true]);
    }

    /**
     * Moves a sent message forward (sent → delivered → read) or marks it failed
     * when WhatsApp reports an error (ack -1) before it was delivered.
     */
    private function acknowledge(Request $request, string $tenantId): void
    {
        $wahaId = WahaClient::shortMessageId((string) $request->input('payload.id', ''));
        $ack = (int) $request->input('payload.ack', 0);
        $ackName = strtoupper((string) $request->input('payload.ackName', ''));
        $next = match (true) {
            $ack === -1 || $ackName === 'ERROR' => 'failed',
            $ack >= 3 || $ackName === 'READ' || $ackName === 'PLAYED' => 'read',
            $ack === 2 || $ackName === 'DEVICE' => 'delivered',
            $ack === 1 || $ackName === 'SERVER' => 'sent',
            default => null,
        };
        if ($wahaId === null || $next === null) {
            return;
        }

        $this->acknowledgeInbox($tenantId, $wahaId, $next);

        $message = WhatsappMessage::query()
            ->where('tenant_id', $tenantId)
            ->where('waha_message_id', $wahaId)
            ->first();
        if ($message === null) {
            return;
        }

        if ($next === 'failed') {
            if ($message->status === 'sent') {
                $message->status = 'failed';
                $message->skip_reason = 'delivery_failed';
                $message->save();
            }

            return;
        }

        $rank = ['sent' => 1, 'delivered' => 2, 'read' => 3];
        if (array_key_exists($message->status, $rank) && $rank[$next] > $rank[$message->status]) {
            $message->status = $next;
            $message->save();
        }
    }

    /**
     * Moves a bubble in the clinic inbox thread forward the same way.
     */
    private function acknowledgeInbox(string $tenantId, string $wahaId, string $next): void
    {
        $bubble = WhatsappInboxMessage::query()
            ->where('tenant_id', $tenantId)
            ->where('waha_message_id', $wahaId)
            ->first();
        if ($bubble === null) {
            return;
        }

        $rank = ['sent' => 1, 'delivered' => 2, 'read' => 3];
        $current = (string) $bubble->status;
        if ($next === 'failed') {
            if ($current === 'sent') {
                $bubble->status = 'failed';
                $bubble->save();
            }

            return;
        }

        if (array_key_exists($current, $rank) && $rank[$next] > $rank[$current]) {
            $bubble->status = $next;
            $bubble->save();
        }
    }
}
