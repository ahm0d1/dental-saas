<?php

namespace Tests\Feature\Whatsapp;

use App\Console\Commands\DispatchDueWhatsappReminders;
use App\Models\AdminUser;
use App\Models\Appointment;
use App\Models\BookingConsent;
use App\Models\ClinicBookingSetting;
use App\Models\Patient;
use App\Models\StaffNotification;
use App\Models\Tenant;
use App\Models\User;
use App\Models\WaitlistEntry;
use App\Models\WhatsappAccount;
use App\Models\WhatsappMessage;
use App\Services\Scheduling\BookingLifecycleService;
use App\Services\Whatsapp\WhatsappBookingNotifier;
use App\Services\Whatsapp\WhatsappMessageSender;
use App\Services\Whatsapp\WhatsappSessionTracker;
use App\Services\Whatsapp\WhatsappTemplates;
use App\Support\Tenancy\CurrentTenant;
use App\Support\Tenancy\TenantContext;
use Illuminate\Http\Client\ConnectionException;
use Illuminate\Support\Carbon;
use Illuminate\Support\Facades\Http;
use Illuminate\Support\Sleep;
use Illuminate\Testing\TestResponse;
use Laravel\Sanctum\Sanctum;
use Tests\TestCase;

class WhatsappBookingTest extends TestCase
{
    private int $sends = 0;

    private string $sessionStatus = 'WORKING';

    private bool $failSend = false;

    private ?int $sendStatus = null;

    /** @var list<string> */
    private array $texts = [];

    protected function setUp(): void
    {
        parent::setUp();
        config([
            'services.whatsapp.enabled' => true,
            'services.whatsapp.confirmation_enabled' => true,
            'services.whatsapp.reminder_enabled' => true,
            'services.waha.base_url' => 'https://waha.test',
            'services.waha.key' => 'test-key',
            'services.waha.webhook_secret' => 'hook-secret',
            'services.waha.timeout' => 5,
        ]);
        $this->fakeWaha();
        Sleep::fake();
    }

    public function test_submitting_a_booking_does_not_send_whatsapp(): void
    {
        [, $doctor] = $this->clinic();
        $this->pending($doctor, Carbon::parse('2027-04-04 09:00:00', 'Africa/Cairo'));

        $this->assertSame(0, WhatsappMessage::query()->count());
        $this->assertSame(0, $this->sends);
    }

    public function test_confirming_an_online_booking_sends_one_confirmation_and_schedules_one_reminder(): void
    {
        [$owner, $doctor] = $this->clinic();
        $appointment = $this->confirm($owner, $doctor, Carbon::parse('2027-04-04 09:00:00', 'Africa/Cairo'));

        // The request only adds the message to the outbox; it never waits on WAHA.
        $this->assertSame(0, $this->sends);
        $this->assertSame('queued', WhatsappMessage::query()->where('type', 'confirmation')->value('status'));

        $this->deliver();

        $this->assertSame(1, $this->sends);
        $this->assertSame(1, WhatsappMessage::query()->where('type', 'confirmation')->where('status', 'sent')->count());
        $reminder = WhatsappMessage::query()->where('type', 'reminder')->firstOrFail();
        $this->assertSame('queued', $reminder->status);
        $this->assertTrue($reminder->scheduled_at->equalTo($appointment->scheduled_at->copy()->subHours(24)));
        $this->assertStringContainsString('تم تأكيد حجزك', WhatsappMessage::query()->where('type', 'confirmation')->value('body'));
    }

    public function test_repeating_confirm_does_not_send_another_confirmation(): void
    {
        [$owner, $doctor] = $this->clinic();
        $appointment = $this->confirm($owner, $doctor, Carbon::parse('2027-04-05 09:00:00', 'Africa/Cairo'));
        $this->deliver();

        $this->postJson('/api/v1/booking-requests/'.$appointment->id.'/confirm', ['create_new' => true, 'appointment_type' => 'consultation'])
            ->assertUnprocessable();
        $this->deliver();

        $this->assertSame(1, $this->sends);
        $this->assertSame(1, WhatsappMessage::query()->where('type', 'confirmation')->count());
    }

    public function test_a_booking_confirmed_within_24_hours_gets_no_reminder(): void
    {
        [$owner, $doctor] = $this->clinic();
        $now = Carbon::parse('2027-04-01 09:00:00', 'Africa/Cairo');
        Carbon::setTestNow($now);

        $this->confirm($owner, $doctor, $now->copy()->addHours(20));
        $this->assertSame(0, WhatsappMessage::query()->where('type', 'reminder')->count());

        $this->confirm($owner, $doctor, $now->copy()->addHours(24), '01012345679', 'Nour Ali');
        $this->assertSame(0, WhatsappMessage::query()->where('type', 'reminder')->count());
    }

    public function test_a_booking_confirmed_just_over_24_hours_gets_one_reminder(): void
    {
        [$owner, $doctor] = $this->clinic();
        $now = Carbon::parse('2027-04-01 09:00:00', 'Africa/Cairo');
        Carbon::setTestNow($now);

        $this->confirm($owner, $doctor, $now->copy()->addHours(25));

        $this->assertSame(1, WhatsappMessage::query()->where('type', 'reminder')->where('status', 'queued')->count());
    }

    public function test_the_reminder_is_sent_at_the_24_hour_mark_and_not_before(): void
    {
        [$owner, $doctor] = $this->clinic();
        $appointment = $this->confirm($owner, $doctor, Carbon::parse('2027-04-08 11:00:00', 'Africa/Cairo'));
        $this->deliver();
        $this->assertSame(1, $this->sends);

        Carbon::setTestNow($appointment->scheduled_at->copy()->subHours(24)->subMinute());
        $this->artisan('whatsapp:dispatch-due')->assertSuccessful();
        $this->assertSame(1, $this->sends);

        Carbon::setTestNow($appointment->scheduled_at->copy()->subHours(24));
        $this->artisan('whatsapp:dispatch-due')->assertSuccessful();
        $this->assertSame(2, $this->sends);
        $this->assertSame('sent', WhatsappMessage::query()->where('type', 'reminder')->value('status'));
        $this->assertStringContainsString('نذكرك بموعدك', WhatsappMessage::query()->where('type', 'reminder')->value('body'));
    }

    public function test_a_cancelled_appointment_does_not_receive_the_reminder(): void
    {
        [$owner, $doctor] = $this->clinic();
        $appointment = $this->confirm($owner, $doctor, Carbon::parse('2027-04-09 11:00:00', 'Africa/Cairo'));
        $this->deliver();
        $this->postJson('/api/v1/booking-requests/'.$appointment->id.'/cancel', ['reason' => 'clinic'])->assertOk();
        $this->deliver();

        Carbon::setTestNow($appointment->scheduled_at->copy()->subHours(24));
        $this->artisan('whatsapp:dispatch-due')->assertSuccessful();

        $this->assertSame('cancelled', WhatsappMessage::query()->where('type', 'reminder')->value('status'));
        $this->assertSame('sent', WhatsappMessage::query()->where('type', 'cancellation')->value('status'));
        $this->assertSame(2, $this->sends);
    }

    public function test_rescheduling_replaces_the_pending_reminder_and_does_not_confirm_again(): void
    {
        [$owner, $doctor] = $this->clinic();
        $appointment = $this->confirm($owner, $doctor, Carbon::parse('2027-04-10 11:00:00', 'Africa/Cairo'));
        $this->deliver();
        $next = Carbon::parse('2027-04-12 15:00:00', 'Africa/Cairo')->utc();
        $request = app(BookingLifecycleService::class)->requestReschedule($appointment, $doctor->id, $next, 30);

        $this->postJson('/api/v1/reschedule-requests/'.$request->id.'/approve')->assertOk();

        $this->assertSame(1, WhatsappMessage::query()->where('type', 'confirmation')->count());
        $this->assertSame(1, $this->sends);
        $this->assertSame(1, WhatsappMessage::query()->where('type', 'reminder')->where('status', 'cancelled')->count());
        $queued = WhatsappMessage::query()->where('type', 'reminder')->where('status', 'queued')->firstOrFail();
        $this->assertTrue($queued->scheduled_at->equalTo($next->copy()->subHours(24)));
    }

    public function test_updating_unrelated_appointment_data_does_not_duplicate_messages(): void
    {
        [$owner, $doctor] = $this->clinic();
        $appointment = $this->confirm($owner, $doctor, Carbon::parse('2027-04-11 11:00:00', 'Africa/Cairo'));
        $this->deliver();

        $this->patchJson('/api/v1/appointments/'.$appointment->id, ['notes' => 'bring the old x-ray'])->assertOk();

        $this->assertSame(1, WhatsappMessage::query()->where('type', 'confirmation')->count());
        $this->assertSame(1, WhatsappMessage::query()->where('type', 'reminder')->where('status', 'queued')->count());
        $this->assertSame(1, $this->sends);
    }

    public function test_unchecking_booking_whatsapp_stops_messages_while_the_number_stays_connected(): void
    {
        [$owner, $doctor] = $this->clinic();
        ClinicBookingSetting::query()->update(['whatsapp_enabled' => false]);
        $this->confirm($owner, $doctor, Carbon::parse('2027-05-01 11:00:00', 'Africa/Cairo'));
        $this->assertSame(0, WhatsappMessage::query()->count());
        $this->assertSame(0, $this->sends);

        ClinicBookingSetting::query()->update(['whatsapp_enabled' => true]);
        $appointment = $this->confirm($owner, $doctor, Carbon::parse('2027-05-02 11:00:00', 'Africa/Cairo'), '01012345679', 'Nour Ali');
        $this->deliver();
        $this->assertSame(1, $this->sends);
        $reminder = WhatsappMessage::query()->where('appointment_id', $appointment->id)->where('type', 'reminder')->firstOrFail();

        ClinicBookingSetting::query()->update(['whatsapp_enabled' => false]);
        app(WhatsappMessageSender::class)->send($reminder->id);

        $this->assertSame('skipped', $reminder->refresh()->status);
        $this->assertSame('whatsapp_disabled', $reminder->skip_reason);
        $this->assertSame(1, $this->sends);
    }

    public function test_the_global_switch_and_clinic_switch_block_sending(): void
    {
        [$owner, $doctor] = $this->clinic(false);
        config(['services.whatsapp.enabled' => false]);
        $this->confirm($owner, $doctor, Carbon::parse('2027-04-13 11:00:00', 'Africa/Cairo'));
        $this->assertSame(0, WhatsappMessage::query()->count());
        $this->assertSame(0, $this->sends);

        config(['services.whatsapp.enabled' => true]);
        $settings = app(WhatsappBookingNotifier::class)->settings();
        $settings->update(['enabled' => false]);
        $second = $this->confirm($owner, $doctor, Carbon::parse('2027-04-14 11:00:00', 'Africa/Cairo'), '01012345679', 'Nour Ali');
        $this->deliver();
        $this->assertSame('skipped', WhatsappMessage::query()->where('appointment_id', $second->id)->where('type', 'confirmation')->value('status'));
        $this->assertSame(0, $this->sends);

        $settings->update(['enabled' => true]);
        WhatsappAccount::query()->update(['enabled' => false]);
        $third = $this->confirm($owner, $doctor, Carbon::parse('2027-04-15 11:00:00', 'Africa/Cairo'), '01012345670', 'Hana Ali');
        $this->deliver();
        $this->assertSame('clinic_disabled', WhatsappMessage::query()->where('appointment_id', $third->id)->where('type', 'confirmation')->value('skip_reason'));
        $this->assertSame(0, $this->sends);
    }

    public function test_disabling_one_message_type_leaves_the_other_alone(): void
    {
        [$owner, $doctor] = $this->clinic();
        $settings = app(WhatsappBookingNotifier::class)->settings();
        $settings->update(['reminder_enabled' => false]);
        $this->confirm($owner, $doctor, Carbon::parse('2027-04-16 11:00:00', 'Africa/Cairo'));
        $this->deliver();
        $this->assertSame(1, WhatsappMessage::query()->where('type', 'confirmation')->where('status', 'sent')->count());
        $this->assertSame(0, WhatsappMessage::query()->where('type', 'reminder')->count());

        $settings->update(['reminder_enabled' => true, 'confirmation_enabled' => false]);
        $this->confirm($owner, $doctor, Carbon::parse('2027-04-17 11:00:00', 'Africa/Cairo'), '01012345679', 'Nour Ali');
        $this->assertSame(1, WhatsappMessage::query()->where('type', 'confirmation')->count());
        $this->assertSame(1, WhatsappMessage::query()->where('type', 'reminder')->where('status', 'queued')->count());
    }

    public function test_an_invalid_phone_is_skipped_without_calling_waha(): void
    {
        [$owner, $doctor] = $this->clinic();
        $appointment = $this->confirm($owner, $doctor, Carbon::parse('2027-04-18 11:00:00', 'Africa/Cairo'));
        $appointment->patient->update(['phone' => '12345']);
        $message = WhatsappMessage::query()->where('appointment_id', $appointment->id)->where('type', 'confirmation')->firstOrFail();

        app(WhatsappMessageSender::class)->send($message->id);

        $this->assertSame('skipped', $message->refresh()->status);
        $this->assertSame('invalid_phone', $message->skip_reason);
        $this->assertSame(0, $this->sends);
    }

    public function test_a_disconnected_session_keeps_the_message_queued_and_sends_after_reconnect(): void
    {
        [$owner, $doctor] = $this->clinic();
        $this->sessionStatus = 'STOPPED';
        $appointment = $this->confirm($owner, $doctor, Carbon::parse('2027-04-19 11:00:00', 'Africa/Cairo'));
        $this->deliver();

        $message = WhatsappMessage::query()->where('appointment_id', $appointment->id)->where('type', 'confirmation')->firstOrFail();
        $this->assertSame('queued', $message->status);
        $this->assertSame('waiting_session', $message->skip_reason);
        $this->assertTrue($message->scheduled_at->equalTo(now()->addMinutes(WhatsappMessageSender::RETRY_MINUTES)));
        $this->assertSame('stopped', WhatsappAccount::query()->value('status'));
        $this->assertSame(1, StaffNotification::query()->withoutGlobalScopes()->where('type', WhatsappSessionTracker::ALERT_TYPE)->count());
        $this->assertSame(0, $this->sends);

        $this->sessionStatus = 'WORKING';
        $this->deliver();
        $this->assertSame(0, $this->sends);

        Carbon::setTestNow(now()->addMinutes(WhatsappMessageSender::RETRY_MINUTES));
        $this->deliver();

        $this->assertSame(1, $this->sends);
        $this->assertSame('sent', $message->refresh()->status);
    }

    public function test_a_reminder_stops_retrying_two_hours_before_the_appointment(): void
    {
        [$owner, $doctor] = $this->clinic();
        $appointment = $this->confirm($owner, $doctor, Carbon::parse('2027-04-23 11:00:00', 'Africa/Cairo'));
        $this->deliver();
        $this->sessionStatus = 'STOPPED';

        Carbon::setTestNow($appointment->scheduled_at->copy()->subHours(24));
        $this->deliver();
        $reminder = WhatsappMessage::query()->where('type', 'reminder')->firstOrFail();
        $this->assertSame('queued', $reminder->status);
        $this->assertSame('waiting_session', $reminder->skip_reason);

        Carbon::setTestNow($appointment->scheduled_at->copy()->subHours(2)->subMinutes(3));
        $this->deliver();

        $this->assertSame('failed', $reminder->refresh()->status);
        $this->assertSame('session_disconnected', $reminder->skip_reason);
        $this->assertSame(1, $this->sends);
    }

    public function test_a_message_stuck_in_processing_is_marked_interrupted_and_not_sent_again(): void
    {
        [$owner, $doctor] = $this->clinic();
        $appointment = $this->confirm($owner, $doctor, Carbon::parse('2027-04-24 11:00:00', 'Africa/Cairo'));
        $message = WhatsappMessage::query()->where('appointment_id', $appointment->id)->where('type', 'confirmation')->firstOrFail();
        WhatsappMessage::query()->whereKey($message->id)->update(['status' => 'processing', 'updated_at' => now()]);

        Carbon::setTestNow(now()->addMinutes(9));
        $this->deliver();
        $this->assertSame('processing', $message->refresh()->status);

        Carbon::setTestNow(now()->addMinutes(2));
        $this->deliver();

        $this->assertSame('failed', $message->refresh()->status);
        $this->assertSame('interrupted', $message->skip_reason);
        $this->assertSame(0, $this->sends);
    }

    public function test_messages_from_one_number_are_spaced_and_capped_per_run(): void
    {
        [$owner, $doctor] = $this->clinic();
        $appointment = $this->confirm($owner, $doctor, Carbon::parse('2027-04-25 11:00:00', 'Africa/Cairo'));
        $first = WhatsappMessage::query()->where('appointment_id', $appointment->id)->where('type', 'confirmation')->firstOrFail();
        foreach (range(1, 9) as $copy) {
            $first->replicate()->fill(['idempotency_key' => 'confirm-copy:'.$copy])->save();
        }

        $this->deliver();

        $perRun = DispatchDueWhatsappReminders::PER_CLINIC;
        $this->assertSame($perRun, $this->sends);
        Sleep::assertSleptTimes($perRun - 1);
        $this->assertSame(10 - $perRun, WhatsappMessage::query()->where('status', 'queued')->where('type', 'confirmation')->count());

        $this->deliver();
        $this->assertSame(10, $this->sends);
    }

    public function test_resending_a_failed_message_puts_it_back_in_the_outbox(): void
    {
        [$owner, $doctor] = $this->clinic();
        $appointment = $this->confirm($owner, $doctor, Carbon::parse('2027-04-26 11:00:00', 'Africa/Cairo'));
        $message = WhatsappMessage::query()->where('appointment_id', $appointment->id)->where('type', 'confirmation')->firstOrFail();
        $message->update(['status' => 'failed', 'skip_reason' => 'interrupted']);

        $this->postJson('/api/v1/appointments/'.$appointment->id.'/whatsapp/'.$message->id.'/resend')
            ->assertOk()
            ->assertJsonPath('data.status', 'queued');
        $this->assertSame(0, $this->sends);

        $this->deliver();

        $this->assertSame(1, $this->sends);
        $this->assertSame('sent', $message->refresh()->status);
    }

    public function test_running_the_send_job_twice_does_not_send_twice(): void
    {
        [$owner, $doctor] = $this->clinic();
        $appointment = $this->confirm($owner, $doctor, Carbon::parse('2027-04-20 11:00:00', 'Africa/Cairo'));
        $message = WhatsappMessage::query()->where('appointment_id', $appointment->id)->where('type', 'confirmation')->firstOrFail();

        $this->deliver();
        $this->deliver();
        app(WhatsappMessageSender::class)->send($message->id);

        $this->assertSame(1, $this->sends);
        $this->assertSame('sent', $message->refresh()->status);
    }

    public function test_a_clinic_cannot_read_another_clinics_whatsapp_records_and_staff_cannot_open_admin(): void
    {
        [$owner, $doctor] = $this->clinic();
        $appointment = $this->confirm($owner, $doctor, Carbon::parse('2027-04-21 11:00:00', 'Africa/Cairo'));
        $other = Tenant::factory()->create();
        WhatsappAccount::query()->create([
            'tenant_id' => $other->id,
            'session_name' => 'clinic-other',
            'status' => 'working',
            'enabled' => true,
        ]);

        Sanctum::actingAs($owner, ['*']);
        $this->getJson('/admin/whatsapp')->assertForbidden();

        Sanctum::actingAs(AdminUser::factory()->create(), ['*']);
        $own = $this->getJson('/admin/whatsapp/clinics/'.$owner->tenant_id.'/messages')->assertOk()->json('data.items');
        $foreign = $this->getJson('/admin/whatsapp/clinics/'.$other->id.'/messages')->assertOk()->json('data.items');

        $this->assertSame($appointment->id, $own[0]['appointment_id']);
        $this->assertSame([], $foreign);
        $this->assertStringContainsString('•', $own[0]['phone_masked']);
        $this->assertArrayNotHasKey('phone_e164', $own[0]);
    }

    public function test_admin_cannot_give_a_clinic_another_clinics_session_name(): void
    {
        [$owner] = $this->clinic();
        $other = Tenant::factory()->create();
        Sanctum::actingAs(AdminUser::factory()->create(), ['*']);

        $this->patchJson('/admin/whatsapp/clinics/'.$other->id, ['session_name' => 'clinic-test'])
            ->assertUnprocessable()
            ->assertJsonValidationErrors('session_name');
        $this->patchJson('/admin/whatsapp/clinics/'.$owner->tenant_id, ['session_name' => 'clinic-test', 'monthly_limit' => 50])
            ->assertOk();
    }

    public function test_waha_acknowledgements_update_the_matching_message_only(): void
    {
        [$owner, $doctor] = $this->clinic();
        $appointment = $this->confirm($owner, $doctor, Carbon::parse('2027-04-22 11:00:00', 'Africa/Cairo'));
        $this->deliver();
        $message = WhatsappMessage::query()->where('appointment_id', $appointment->id)->where('type', 'confirmation')->firstOrFail();
        $this->assertSame('waha-1', $message->waha_message_id);

        // The ack uses WAHA's long id format; it still matches the stored short id.
        $this->postWebhook([
            'event' => 'message.ack',
            'session' => 'clinic-test',
            'payload' => ['id' => 'true_201012345678@c.us_waha-1', 'ack' => 3, 'ackName' => 'READ'],
        ])->assertOk();
        $this->postWebhook([
            'event' => 'message.ack',
            'session' => 'clinic-test',
            'payload' => ['id' => 'waha-1', 'ack' => 2, 'ackName' => 'DEVICE'],
        ])->assertOk();
        $this->postWebhook([
            'event' => 'session.status',
            'session' => 'clinic-test',
            'payload' => ['status' => 'WORKING'],
            'me' => ['id' => '201012345678@c.us'],
        ])->assertOk();

        $this->assertSame('read', $message->refresh()->status);
        $this->assertSame('working', WhatsappAccount::query()->where('session_name', 'clinic-test')->value('status'));
        $this->call('POST', '/api/v1/webhooks/waha', [], [], [], [
            'CONTENT_TYPE' => 'application/json',
            'HTTP_X_WEBHOOK_HMAC' => 'nope',
        ], '{"event":"message.ack"}')->assertUnauthorized();
    }

    public function test_an_error_ack_marks_a_sent_message_failed(): void
    {
        [$owner, $doctor] = $this->clinic();
        $appointment = $this->confirm($owner, $doctor, Carbon::parse('2027-04-27 11:00:00', 'Africa/Cairo'));
        $this->deliver();
        $message = WhatsappMessage::query()->where('appointment_id', $appointment->id)->where('type', 'confirmation')->firstOrFail();

        $this->postWebhook([
            'event' => 'message.ack',
            'session' => 'clinic-test',
            'payload' => ['id' => 'true_201012345678@c.us_waha-1', 'ack' => -1, 'ackName' => 'ERROR'],
        ])->assertOk();
        $this->postWebhook([
            'event' => 'message.ack',
            'session' => 'clinic-test',
            'payload' => ['id' => 'waha-1', 'ack' => 1, 'ackName' => 'SERVER'],
        ])->assertOk();

        $message->refresh();
        $this->assertSame('failed', $message->status);
        $this->assertSame('delivery_failed', $message->skip_reason);
    }

    public function test_the_clinic_is_alerted_once_when_its_working_number_drops(): void
    {
        $this->clinic();

        foreach (['FAILED', 'FAILED', 'SCAN_QR_CODE'] as $status) {
            $this->postWebhook([
                'event' => 'session.status',
                'session' => 'clinic-test',
                'payload' => ['status' => $status],
            ])->assertOk();
        }

        $this->assertSame(1, StaffNotification::query()->withoutGlobalScopes()->where('type', WhatsappSessionTracker::ALERT_TYPE)->count());
        $this->getJson('/api/v1/booking-alerts')
            ->assertOk()
            ->assertJsonPath('data.items.0.type', WhatsappSessionTracker::ALERT_TYPE);

        // After staff read it, the next drop alerts again.
        $this->postJson('/api/v1/booking-alerts/read')->assertOk();
        foreach (['WORKING', 'FAILED'] as $status) {
            $this->postWebhook([
                'event' => 'session.status',
                'session' => 'clinic-test',
                'payload' => ['status' => $status],
            ])->assertOk();
        }
        $this->assertSame(2, StaffNotification::query()->withoutGlobalScopes()->where('type', WhatsappSessionTracker::ALERT_TYPE)->count());
    }

    public function test_disconnecting_on_purpose_does_not_alert(): void
    {
        $this->clinic();

        $this->postJson('/api/v1/clinic/whatsapp/logout', ['confirm' => true])->assertOk();
        $this->postWebhook([
            'event' => 'session.status',
            'session' => 'clinic-test',
            'payload' => ['status' => 'SCAN_QR_CODE'],
        ])->assertOk();

        $this->assertSame(0, StaffNotification::query()->withoutGlobalScopes()->where('type', WhatsappSessionTracker::ALERT_TYPE)->count());
        $this->assertSame('scan_qr', WhatsappAccount::query()->value('status'));
    }

    public function test_a_reception_appointment_more_than_24_hours_away_gets_one_reminder_and_no_confirmation(): void
    {
        [, $doctor] = $this->clinic();
        $patient = Patient::factory()->create(['phone' => '01055555555', 'whatsapp_opt_in' => null]);
        Carbon::setTestNow(Carbon::parse('2027-05-01 09:00:00', 'Africa/Cairo')->utc());
        $start = Carbon::parse('2027-05-04 11:00:00', 'Africa/Cairo')->utc();

        $this->postJson('/api/v1/appointments', [
            'patient_id' => $patient->id,
            'doctor_id' => $doctor->id,
            'scheduled_at' => $start->toIso8601String(),
            'duration_minutes' => 30,
        ])->assertCreated();

        $this->assertSame(0, $this->sends);
        $this->assertSame(0, WhatsappMessage::query()->where('type', 'confirmation')->count());
        $reminder = WhatsappMessage::query()->where('type', 'reminder')->firstOrFail();
        $this->assertSame('queued', $reminder->status);
        $this->assertTrue($reminder->scheduled_at->equalTo($start->copy()->subHours(24)));
    }

    public function test_a_waitlist_booking_gets_the_reminder_too(): void
    {
        [, $doctor] = $this->clinic();
        $patient = Patient::factory()->create(['phone' => '01055555557']);
        $entry = WaitlistEntry::factory()->create(['patient_id' => $patient->id, 'duration_minutes' => 30]);
        Carbon::setTestNow(Carbon::parse('2027-05-01 09:00:00', 'Africa/Cairo')->utc());
        $start = Carbon::parse('2027-05-04 11:00:00', 'Africa/Cairo')->utc();

        $this->postJson('/api/v1/waitlist/'.$entry->id.'/book', [
            'doctor_id' => $doctor->id,
            'scheduled_at' => $start->toIso8601String(),
            'duration_minutes' => 30,
        ])->assertCreated();

        $reminder = WhatsappMessage::query()->where('type', 'reminder')->firstOrFail();
        $this->assertSame('queued', $reminder->status);
        $this->assertTrue($reminder->scheduled_at->equalTo($start->copy()->subHours(24)));
    }

    public function test_the_reminder_uses_the_appointment_as_it_is_when_sent(): void
    {
        [$owner, $doctor] = $this->clinic();
        $appointment = $this->confirm($owner, $doctor, Carbon::parse('2027-05-06 11:00:00', 'Africa/Cairo'));
        $this->deliver();
        $other = Patient::factory()->create(['full_name' => 'Mona Other', 'phone' => '01066666666']);
        Appointment::query()->withoutGlobalScopes()->whereKey($appointment->id)->update(['patient_id' => $other->id]);

        Carbon::setTestNow($appointment->scheduled_at->copy()->subHours(24));
        $this->deliver();

        $reminder = WhatsappMessage::query()->where('type', 'reminder')->firstOrFail();
        $this->assertSame('sent', $reminder->status);
        $this->assertSame('+201066666666', $reminder->phone_e164);
        $this->assertStringContainsString('Mona Other', end($this->texts));
        $this->assertStringContainsString('Mona Other', $reminder->body);
    }

    public function test_the_arabic_message_reads_naturally(): void
    {
        [$owner, $doctor] = $this->clinic();
        TenantContext::run((string) $owner->tenant_id, fn () => ClinicBookingSetting::query()->update(['public_name' => 'عيادة البسمة']));
        $appointment = $this->confirm($owner, $doctor, Carbon::parse('2027-05-11 17:30:00', 'Africa/Cairo'));
        Appointment::query()->withoutGlobalScopes()->whereKey($appointment->id)->update(['doctor_id' => null]);

        $body = app(WhatsappBookingNotifier::class)->bodyFor($appointment->fresh(), WhatsappMessage::CONFIRMATION);

        $this->assertStringContainsString('عيادة البسمة', $body);
        $this->assertStringContainsString('5:30 م', $body);
        $this->assertStringNotContainsString('PM', $body);
        $this->assertStringContainsString('مع الطبيب', $body);
    }

    public function test_an_old_template_with_the_retired_address_placeholder_sends_no_braces(): void
    {
        $this->assertSame('Hi Sara at', WhatsappTemplates::render('Hi {{patient_name}} at {{ clinic_address }}', ['patient_name' => 'Sara']));
        $this->expectException(\InvalidArgumentException::class);
        WhatsappTemplates::assertValid('Visit us at {{clinic_address}}');
    }

    public function test_admin_sees_the_webhook_url_but_not_message_text(): void
    {
        [$owner, $doctor] = $this->clinic();
        $this->confirm($owner, $doctor, Carbon::parse('2027-05-12 11:00:00', 'Africa/Cairo'));
        config(['services.waha.webhook_url' => 'https://api.example.test/api/v1/webhooks/waha']);
        Sanctum::actingAs(AdminUser::factory()->create(), ['*']);

        $this->getJson('/admin/whatsapp')->assertOk()
            ->assertJsonPath('data.webhook_url', 'https://api.example.test/api/v1/webhooks/waha');
        $item = $this->getJson('/admin/whatsapp/clinics/'.$owner->tenant_id.'/messages')->assertOk()->json('data.items.0');
        $this->assertArrayNotHasKey('body', $item);
    }

    public function test_template_placeholders_may_have_spaces(): void
    {
        [$owner, $doctor] = $this->clinic();
        app(WhatsappBookingNotifier::class)->settings()->update([
            'confirmation_template' => 'Hi {{ patient_name }}, see you at {{clinic_name}}',
        ]);

        $this->confirm($owner, $doctor, Carbon::parse('2027-05-07 11:00:00', 'Africa/Cairo'));
        $this->deliver();

        $this->assertStringNotContainsString('{{', $this->texts[0]);
        $this->assertStringStartsWith('Hi ', $this->texts[0]);
    }

    public function test_a_suspended_clinic_sends_nothing(): void
    {
        [$owner, $doctor] = $this->clinic();
        $appointment = $this->confirm($owner, $doctor, Carbon::parse('2027-05-08 11:00:00', 'Africa/Cairo'));
        Tenant::query()->whereKey($owner->tenant_id)->update(['status' => 'inactive']);

        $this->deliver();

        $message = WhatsappMessage::query()->where('appointment_id', $appointment->id)->where('type', 'confirmation')->firstOrFail();
        $this->assertSame('skipped', $message->status);
        $this->assertSame('clinic_suspended', $message->skip_reason);
        $this->assertSame(0, $this->sends);
        $this->assertSame('clinic_suspended', app(WhatsappBookingNotifier::class)->sendingBlockedBy((string) $owner->tenant_id));
    }

    public function test_a_server_error_while_sending_is_not_retried(): void
    {
        [$owner, $doctor] = $this->clinic();
        $appointment = $this->confirm($owner, $doctor, Carbon::parse('2027-05-09 11:00:00', 'Africa/Cairo'));
        $this->sendStatus = 500;

        $this->deliver();
        Carbon::setTestNow(now()->addMinutes(WhatsappMessageSender::RETRY_MINUTES));
        $this->deliver();

        $message = WhatsappMessage::query()->where('appointment_id', $appointment->id)->where('type', 'confirmation')->firstOrFail();
        $this->assertSame('failed', $message->status);
        $this->assertSame('ambiguous_timeout', $message->skip_reason);
        $this->assertSame(1, $message->attempts);
    }

    public function test_the_clinic_page_says_what_stops_sending(): void
    {
        [$owner] = $this->clinic();

        $this->getJson('/api/v1/clinic/whatsapp')->assertOk()->assertJsonPath('data.sending_blocked_by', null);

        TenantContext::run((string) $owner->tenant_id, fn () => ClinicBookingSetting::query()->update(['whatsapp_enabled' => false]));
        $this->getJson('/api/v1/clinic/whatsapp')->assertOk()->assertJsonPath('data.sending_blocked_by', 'clinic_whatsapp_off');

        TenantContext::run((string) $owner->tenant_id, fn () => ClinicBookingSetting::query()->update(['whatsapp_enabled' => true]));
        WhatsappAccount::query()->update(['status' => 'stopped']);
        $this->getJson('/api/v1/clinic/whatsapp')->assertOk()->assertJsonPath('data.sending_blocked_by', 'not_connected');
    }

    public function test_admin_counts_each_message_type_and_filters_before_paging(): void
    {
        [$owner, $doctor] = $this->clinic();
        $appointment = $this->confirm($owner, $doctor, Carbon::parse('2027-05-10 11:00:00', 'Africa/Cairo'));
        $this->postJson('/api/v1/booking-requests/'.$appointment->id.'/cancel')->assertOk();
        Tenant::factory()->count(2)->create();

        Sanctum::actingAs(AdminUser::factory()->create(), ['*']);
        $this->getJson('/admin/whatsapp')->assertOk()
            ->assertJsonPath('data.totals.confirmations', 1)
            ->assertJsonPath('data.totals.cancellations', 1)
            // The reminder queued at confirmation still counts after it was cancelled.
            ->assertJsonPath('data.totals.reminders', 1);

        $rows = $this->getJson('/admin/whatsapp/clinics?type=cancellation')->assertOk();
        $rows->assertJsonPath('data.meta.total', 1)
            ->assertJsonPath('data.items.0.tenant_id', $owner->tenant_id)
            ->assertJsonPath('data.items.0.cancellations', 1)
            ->assertJsonPath('data.items.0.reminders', 1);
        $this->getJson('/admin/whatsapp/clinics?connection=not_assigned')->assertOk()->assertJsonPath('data.meta.total', 2);
    }

    public function test_a_reception_appointment_within_24_hours_gets_no_reminder(): void
    {
        [, $doctor] = $this->clinic();
        $patient = Patient::factory()->create(['phone' => '01055555556']);
        Carbon::setTestNow(Carbon::parse('2027-05-10 09:00:00', 'Africa/Cairo')->utc());
        $start = Carbon::parse('2027-05-10 15:00:00', 'Africa/Cairo')->utc();

        $this->postJson('/api/v1/appointments', [
            'patient_id' => $patient->id,
            'doctor_id' => $doctor->id,
            'scheduled_at' => $start->toIso8601String(),
            'duration_minutes' => 30,
        ])->assertCreated();

        $this->assertSame(0, WhatsappMessage::query()->count());
        $this->assertSame(0, $this->sends);
    }

    public function test_cancelling_a_confirmed_online_appointment_sends_one_cancellation(): void
    {
        [$owner, $doctor] = $this->clinic();
        $appointment = $this->confirm($owner, $doctor, Carbon::parse('2027-06-01 11:00:00', 'Africa/Cairo'));

        $this->postJson('/api/v1/booking-requests/'.$appointment->id.'/cancel', ['reason' => 'clinic'])->assertOk();
        $this->postJson('/api/v1/booking-requests/'.$appointment->id.'/cancel', ['reason' => 'clinic'])->assertUnprocessable();

        $this->assertSame(1, WhatsappMessage::query()->where('type', 'cancellation')->count());
        $this->assertSame('cancellation:'.$appointment->id, WhatsappMessage::query()->where('type', 'cancellation')->value('idempotency_key'));
        $this->assertStringContainsString('تم إلغاء موعدك', WhatsappMessage::query()->where('type', 'cancellation')->value('body'));
    }

    public function test_cancelling_a_pending_request_sends_one_rejection(): void
    {
        [, $doctor] = $this->clinic();
        $appointment = $this->pending($doctor, Carbon::parse('2027-06-02 11:00:00', 'Africa/Cairo'));

        $this->postJson('/api/v1/booking-requests/'.$appointment->id.'/cancel')->assertOk();

        $this->assertSame(1, WhatsappMessage::query()->where('type', 'rejection')->count());
        $this->assertSame('rejection:'.$appointment->id, WhatsappMessage::query()->where('type', 'rejection')->value('idempotency_key'));
        $this->assertStringContainsString('لم نتمكن من قبول طلب حجزك', WhatsappMessage::query()->where('type', 'rejection')->value('body'));
        $this->assertSame(0, WhatsappMessage::query()->where('type', 'cancellation')->count());
    }

    public function test_a_down_waha_keeps_the_cancellation_and_sends_it_once_after_recovery(): void
    {
        [$owner, $doctor] = $this->clinic();
        $appointment = $this->confirm($owner, $doctor, Carbon::parse('2027-06-03 11:00:00', 'Africa/Cairo'));
        $this->deliver();
        $this->failSend = true;

        $this->postJson('/api/v1/booking-requests/'.$appointment->id.'/cancel')->assertOk();
        $this->deliver();

        $this->assertSame('cancelled', $appointment->refresh()->status->value);
        $cancellation = WhatsappMessage::query()->where('type', 'cancellation')->firstOrFail();
        $this->assertSame('queued', $cancellation->status);
        $this->assertSame('waha_unavailable', $cancellation->skip_reason);

        $this->failSend = false;
        Carbon::setTestNow(now()->addMinutes(WhatsappMessageSender::RETRY_MINUTES));
        $this->deliver();

        $this->assertSame('sent', WhatsappMessage::query()->where('type', 'cancellation')->value('status'));
        $this->assertSame(1, WhatsappMessage::query()->where('type', 'cancellation')->where('status', 'sent')->count());
    }

    public function test_a_patient_who_asked_to_stop_gets_a_skipped_cancellation(): void
    {
        [$owner, $doctor] = $this->clinic();
        $appointment = $this->confirm($owner, $doctor, Carbon::parse('2027-06-04 11:00:00', 'Africa/Cairo'));
        BookingConsent::query()->where('appointment_id', $appointment->id)->delete();
        $appointment->patient->forceFill(['whatsapp_opt_in' => false])->save();
        $sentBefore = $this->sends;

        $this->postJson('/api/v1/booking-requests/'.$appointment->id.'/cancel')->assertOk();

        $row = WhatsappMessage::query()->where('type', 'cancellation')->firstOrFail();
        $this->assertSame('skipped', $row->status);
        $this->assertSame('opted_out', $row->skip_reason);
        $this->assertSame($sentBefore, $this->sends);
    }

    public function test_a_reminder_goes_to_every_patient_except_one_who_asked_to_stop(): void
    {
        [, $doctor] = $this->clinic();
        $stopped = Patient::factory()->create(['phone' => '01077777771', 'whatsapp_opt_in' => false]);
        $notAsked = Patient::factory()->create(['phone' => '01077777772', 'whatsapp_opt_in' => null]);
        Carbon::setTestNow(Carbon::parse('2027-06-10 09:00:00', 'Africa/Cairo')->utc());
        $start = Carbon::parse('2027-06-13 11:00:00', 'Africa/Cairo')->utc();
        foreach ([$stopped, $notAsked] as $index => $patient) {
            $this->postJson('/api/v1/appointments', [
                'patient_id' => $patient->id,
                'doctor_id' => $doctor->id,
                'scheduled_at' => $start->copy()->addHour($index)->toIso8601String(),
                'duration_minutes' => 30,
            ])->assertCreated();
        }

        // Both reminders are due once the later one is.
        Carbon::setTestNow($start->copy()->addHour()->subHours(24));
        $this->deliver();

        $this->assertSame('skipped', WhatsappMessage::query()->where('phone_e164', '+201077777771')->value('status'));
        $this->assertSame('opted_out', WhatsappMessage::query()->where('phone_e164', '+201077777771')->value('skip_reason'));
        $this->assertSame(1, $this->sends);
    }

    public function test_staff_can_record_that_a_patient_asked_to_stop_and_undo_it(): void
    {
        [$owner] = $this->clinic();
        $patient = Patient::factory()->create(['whatsapp_opt_in' => true]);

        $this->putJson('/api/v1/patients/'.$patient->id, ['whatsapp_opt_out' => true])
            ->assertOk()
            ->assertJsonPath('data.whatsapp_opt_out', true);
        $patient->refresh();
        $this->assertFalse($patient->whatsapp_opt_in);
        $this->assertSame('staff', $patient->whatsapp_opt_in_source);
        $this->assertSame($owner->id, $patient->whatsapp_opt_in_by_user_id);

        $this->putJson('/api/v1/patients/'.$patient->id, ['whatsapp_opt_out' => false])
            ->assertOk()
            ->assertJsonPath('data.whatsapp_opt_out', false);
        $this->assertNull($patient->refresh()->whatsapp_opt_in);
    }

    public function test_booking_online_again_does_not_undo_a_recorded_stop(): void
    {
        [, $doctor] = $this->clinic();
        $patient = Patient::factory()->create(['full_name' => 'Sara Ali', 'phone' => '01012345678', 'whatsapp_opt_in' => false]);
        $start = Carbon::parse('2027-06-14 11:00:00', 'Africa/Cairo');
        Carbon::setTestNow($start->copy()->subDays(3)->setTime(9, 0));

        $pending = $this->pending($doctor, $start);
        $this->postJson('/api/v1/booking-requests/'.$pending->id.'/confirm', [
            'patient_id' => $patient->id,
            'appointment_type' => 'consultation',
        ])->assertOk();
        $this->deliver();

        $this->assertFalse($patient->refresh()->whatsapp_opt_in);
        $this->assertSame('opted_out', WhatsappMessage::query()->where('type', 'confirmation')->value('skip_reason'));
        $this->assertSame(0, $this->sends);
    }

    public function test_an_english_cancellation_uses_the_portal_language_and_contact_phone(): void
    {
        [$owner, $doctor] = $this->clinic();
        // clinic() already created this clinic's booking settings (one row per clinic).
        ClinicBookingSetting::query()->firstOrFail()->update([
            'slug' => 'harbor',
            'public_name' => 'Harbor Dental',
            'contact_phone' => '0225550000',
            'timezone' => 'Africa/Cairo',
        ]);
        $appointment = $this->confirm($owner, $doctor, Carbon::parse('2027-06-05 11:00:00', 'Africa/Cairo'));
        $appointment->update(['portal_locale' => 'en']);

        $this->postJson('/api/v1/booking-requests/'.$appointment->id.'/cancel')->assertOk();

        $body = (string) WhatsappMessage::query()->where('type', 'cancellation')->value('body');
        $this->assertStringContainsString('has been cancelled', $body);
        $this->assertStringContainsString('or call 0225550000', $body);
        $this->assertStringContainsString('Saturday, 5 June 2027', $body);
        $this->assertStringContainsString('11:00 AM', $body);
        $this->assertStringContainsString('/book/harbor', $body);
    }

    public function test_expiring_a_pending_request_sends_nothing(): void
    {
        [, $doctor] = $this->clinic();
        $appointment = $this->pending($doctor, Carbon::parse('2027-06-06 11:00:00', 'Africa/Cairo'));
        $appointment->update(['pending_expires_at' => now()->subMinute()]);

        $this->artisan('bookings:expire-pending')->assertSuccessful();

        $this->assertSame('expired', $appointment->refresh()->status->value);
        $this->assertSame(0, WhatsappMessage::query()->count());
        $this->assertSame(0, $this->sends);
    }

    /**
     * @return array{0: User, 1: User}
     */
    private function clinic(bool $enabled = true): array
    {
        $tenant = Tenant::factory()->create(['name' => 'Harbor Dental', 'working_hours' => null]);
        app(CurrentTenant::class)->set($tenant->id);
        $owner = User::factory()->owner()->create();
        $doctor = User::factory()->doctor()->create(['name' => 'Dr Sara']);
        WhatsappAccount::query()->create([
            'tenant_id' => $tenant->id,
            'session_name' => 'clinic-test',
            'status' => 'working',
            'enabled' => $enabled,
            'confirmation_enabled' => true,
            'reminder_enabled' => true,
        ]);
        ClinicBookingSetting::query()->create([
            'whatsapp_enabled' => true,
            'online_booking_enabled' => true,
        ]);
        Sanctum::actingAs($owner);

        return [$owner, $doctor];
    }

    private function confirm(User $owner, User $doctor, Carbon $start, string $phone = '01012345678', string $name = 'Sara Ali'): Appointment
    {
        if (Carbon::getTestNow() === null) {
            Carbon::setTestNow($start->copy()->timezone('Africa/Cairo')->subDays(3)->setTime(9, 0));
        }
        $created = $this->pending($doctor, $start, $phone, $name);
        $this->postJson('/api/v1/booking-requests/'.$created->id.'/confirm', ['create_new' => true, 'appointment_type' => 'consultation'])->assertOk();

        return $created->refresh();
    }

    private function pending(User $doctor, Carbon $start, string $phone = '01012345678', string $name = 'Sara Ali'): Appointment
    {
        $created = app(BookingLifecycleService::class)->createPending(
            (string) $doctor->tenant_id,
            $doctor->id,
            $start->copy()->utc(),
            30,
            $name,
            $phone,
            true,
        );

        return $created['appointment'];
    }

    private function deliver(): void
    {
        $this->artisan('whatsapp:dispatch-due')->assertSuccessful();
    }

    private function fakeWaha(): void
    {
        $this->sends = 0;
        Http::fake(function ($request) {
            $url = $request->url();
            if (str_contains($url, '/api/sendText')) {
                if ($this->failSend) {
                    throw new ConnectionException('Connection refused');
                }
                if ($this->sendStatus !== null) {
                    return Http::response(['message' => 'boom'], $this->sendStatus);
                }
                $this->sends++;
                $this->texts[] = (string) $request['text'];

                return Http::response(['id' => 'waha-'.$this->sends]);
            }
            if (str_contains($url, '/api/sessions/')) {
                return Http::response(['status' => $this->sessionStatus, 'me' => ['id' => '201012345678@c.us']]);
            }

            return Http::response(['message' => 'unexpected'], 404);
        });
    }

    /**
     * @param  array<string, mixed>  $payload
     */
    private function postWebhook(array $payload): TestResponse
    {
        $body = json_encode($payload, JSON_UNESCAPED_UNICODE);
        $this->assertIsString($body);

        return $this->call('POST', '/api/v1/webhooks/waha', [], [], [], [
            'CONTENT_TYPE' => 'application/json',
            'HTTP_ACCEPT' => 'application/json',
            'HTTP_X_WEBHOOK_HMAC' => hash_hmac('sha512', $body, 'hook-secret'),
        ], $body);
    }

    protected function tearDown(): void
    {
        Carbon::setTestNow();
        parent::tearDown();
    }
}
