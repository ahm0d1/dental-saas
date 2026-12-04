<?php

namespace Tests\Feature\Admin;

use App\Enums\TenantStatus;
use App\Models\AdminAuditLog;
use App\Models\ClinicMember;
use App\Models\Invoice;
use App\Models\Patient;
use App\Models\Payment;
use App\Models\PersonalAccessToken;
use App\Models\Prescription;
use App\Models\StaffNotification;
use App\Models\Tenant;
use App\Models\User;
use App\Models\XrayAttachment;
use App\Services\Admin\ClinicExportService;
use App\Support\Tenancy\CurrentTenant;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Schema;
use RuntimeException;
use Tests\TestCase;

class ClinicExportTest extends TestCase
{
    use PlatformAdminHelpers;

    public function test_admin_downloads_one_clinic_including_soft_deleted_rows_and_records_the_export(): void
    {
        $clinic = Tenant::factory()->create([
            'name' => 'Export Clinic',
            'subdomain' => 'export-clinic',
        ]);
        $other = Tenant::factory()->create(['subdomain' => 'other-clinic']);

        app(CurrentTenant::class)->set($clinic->id);

        $owner = User::factory()->owner()->create();
        $patient = Patient::factory()->create(['tenant_id' => $clinic->id]);
        $invoice = Invoice::factory()->create([
            'patient_id' => $patient->id,
            'created_by' => $owner->id,
        ]);
        $payment = Payment::factory()->create([
            'invoice_id' => $invoice->id,
            'received_by' => $owner->id,
        ]);
        $payment->delete();

        $xrayPath = 'xrays/'.$clinic->id.'/'.$patient->id.'/shot.png';
        $xray = XrayAttachment::query()->create([
            'patient_id' => $patient->id,
            'file_url' => $xrayPath,
            'file_type' => 'image/png',
        ]);

        $imagePath = 'prescriptions/'.$clinic->id.'/'.$patient->id.'/rx.png';
        $prescription = Prescription::query()->create([
            'patient_id' => $patient->id,
            'doctor_id' => $owner->id,
            'image_path' => $imagePath,
        ]);

        $bucket = (string) config('filesystems.disks.avatars.bucket');
        $avatarKey = 'tenants/'.$clinic->id.'/users/'.$owner->id.'/pic.jpg';
        $remember = 'remember-secret-export-token';
        DB::table('users')->where('id', $owner->id)->update([
            'remember_token' => $remember,
            'avatar_url' => 'https://cdn.example/'.$bucket.'/'.$avatarKey,
        ]);
        $plainToken = $owner->createToken('export-device')->plainTextToken;
        $storedToken = (string) PersonalAccessToken::query()->where('tokenable_id', $owner->id)->value('token');
        $passwordHash = (string) $owner->password_hash;

        $clinic->update([
            'logo_path' => 'tenant-logos/'.$clinic->id.'/logo.png',
            'prescription_letterhead_path' => 'prescription-letterheads/'.$clinic->id.'/letter.png',
        ]);

        $notice = StaffNotification::query()->create(['type' => 'booking.new', 'entity_id' => $patient->id, 'body' => 'Clinic notice']);

        app(CurrentTenant::class)->set($other->id);
        $otherNotice = StaffNotification::query()->create(['type' => 'booking.new', 'entity_id' => $patient->id, 'body' => 'Other notice']);
        $guest = User::factory()->doctor()->create();
        $guestHash = (string) $guest->password_hash;
        $otherPatient = Patient::factory()->create(['tenant_id' => $other->id]);
        app(CurrentTenant::class)->clear();

        ClinicMember::query()->create([
            'clinic_id' => $clinic->id,
            'user_id' => $guest->id,
            'is_active' => true,
        ]);

        $admin = $this->actingAsPlatformAdmin();

        $this->getJson('/admin/clinics/'.$clinic->id)
            ->assertOk()
            ->assertJsonPath('data.last_exported_at', null);

        $response = $this->get('/admin/clinics/'.$clinic->id.'/export');
        $response->assertOk();
        $this->assertSame(0, AdminAuditLog::query()->where('action', 'clinic.exported')->count());

        $disposition = (string) $response->headers->get('content-disposition');
        $this->assertMatchesRegularExpression(
            '/attachment; filename="clinic-export-clinic-\d{4}-\d{2}-\d{2}-\d{6}\.json"/',
            $disposition,
        );
        $this->assertStringContainsString('application/json', (string) $response->headers->get('content-type'));

        $body = $response->streamedContent();
        $payload = json_decode($body, true, 512, JSON_THROW_ON_ERROR);

        $this->assertSame($clinic->id, $payload['meta']['clinic_id']);
        $this->assertSame('Export Clinic', $payload['meta']['name']);
        $this->assertSame('export-clinic', $payload['meta']['subdomain']);
        $this->assertSame($admin->id, $payload['meta']['exported_by']);
        $this->assertSame($payload['meta']['counts']['patients'], count($payload['tables']['patients']));
        $this->assertSame($payload['meta']['counts']['payments'], count($payload['tables']['payments']));

        $patientIds = array_column($payload['tables']['patients'], 'id');
        $this->assertContains($patient->id, $patientIds);
        $this->assertNotContains($otherPatient->id, $patientIds);
        $this->assertContains($invoice->id, array_column($payload['tables']['invoices'], 'id'));

        $exportedPayment = collect($payload['tables']['payments'])->firstWhere('id', $payment->id);
        $this->assertNotNull($exportedPayment);
        $this->assertNotNull($exportedPayment['deleted_at']);

        $userIds = array_column($payload['tables']['users'], 'id');
        $this->assertContains($owner->id, $userIds);
        $this->assertContains($guest->id, $userIds);

        $this->assertStringNotContainsString($passwordHash, $body);
        $this->assertStringNotContainsString($guestHash, $body);
        $this->assertStringNotContainsString($remember, $body);
        $this->assertStringNotContainsString($plainToken, $body);
        $this->assertStringNotContainsString($storedToken, $body);
        $this->assertStringNotContainsString('password_hash', $body);
        $this->assertStringNotContainsString('"remember_token"', $body);

        foreach (['personal_access_tokens', 'sessions', 'password_reset_tokens', 'roles', 'admin_users', ...array_keys(ClinicExportService::EXCLUDED_TABLES)] as $excluded) {
            $this->assertArrayNotHasKey($excluded, $payload['tables']);
        }

        $this->assertSame(app(ClinicExportService::class)->exportedTables(), array_keys($payload['tables']));
        foreach ($payload['tables'] as $table => $rows) {
            $this->assertSame($payload['meta']['counts'][$table], count($rows), $table);
        }
        $noticeIds = array_column($payload['tables']['staff_notifications'], 'id');
        $this->assertContains($notice->id, $noticeIds);
        $this->assertNotContains($otherNotice->id, $noticeIds);

        $exportedOwner = collect($payload['tables']['users'])->firstWhere('id', $owner->id);
        $this->assertSame(ClinicExportService::USER_COLUMNS, array_keys($exportedOwner));

        $files = collect($payload['files']);
        $this->assertTrue($files->contains(fn (array $file): bool => $file['disk'] === 'media' && $file['path'] === $xrayPath && $file['row_id'] === $xray->id));
        $this->assertTrue($files->contains(fn (array $file): bool => $file['disk'] === 'media' && $file['path'] === $imagePath && $file['row_id'] === $prescription->id));
        $this->assertTrue($files->contains(fn (array $file): bool => $file['disk'] === 'media' && $file['path'] === 'prescription-letterheads/'.$clinic->id.'/letter.png'));
        $this->assertTrue($files->contains(fn (array $file): bool => $file['disk'] === 'public' && $file['path'] === 'tenant-logos/'.$clinic->id.'/logo.png'));
        $this->assertTrue($files->contains(fn (array $file): bool => $file['disk'] === 'avatars' && $file['path'] === $avatarKey && $file['row_id'] === $owner->id));

        $log = AdminAuditLog::query()->where('action', 'clinic.exported')->sole();
        $this->assertSame($admin->id, $log->admin_user_id);
        $this->assertSame($clinic->id, $log->tenant_id);
        $this->assertSame($clinic->id, $log->target_id);
        $this->assertEquals($payload['meta']['counts'], $log->after_values['counts']);
        $this->assertStringNotContainsString($passwordHash, (string) json_encode($log->after_values));

        $shown = $this->getJson('/admin/clinics/'.$clinic->id)->assertOk();
        $this->assertSame($log->created_at?->toIso8601String(), $shown->json('data.last_exported_at'));
    }

    public function test_every_clinic_table_is_exported_or_left_out_on_purpose(): void
    {
        $tenantTables = collect(DB::select(
            "select table_name from information_schema.columns where table_schema = current_schema() and column_name = 'tenant_id'"
        ))->pluck('table_name')->sort()->values()->all();
        $exported = app(ClinicExportService::class)->exportedTables();
        $excluded = array_keys(ClinicExportService::EXCLUDED_TABLES);

        $this->assertSame([], array_values(array_diff($tenantTables, $exported, $excluded)), 'A table with tenant_id is neither exported nor in EXCLUDED_TABLES.');
        $this->assertSame([], array_values(array_intersect($exported, $excluded)));
        $this->assertSame([], array_values(array_diff($excluded, $tenantTables)), 'EXCLUDED_TABLES names a table that does not exist.');
        $this->assertSame(count($exported), count(array_unique($exported)));
    }

    public function test_every_users_column_is_exported_or_hidden_on_purpose(): void
    {
        $columns = Schema::getColumnListing('users');
        $decided = [...ClinicExportService::USER_COLUMNS, ...ClinicExportService::USER_HIDDEN_COLUMNS];

        sort($columns);
        sort($decided);

        $this->assertSame($columns, $decided, 'Add the new users column to USER_COLUMNS or USER_HIDDEN_COLUMNS.');
    }

    public function test_a_failed_stream_does_not_record_the_export(): void
    {
        $clinic = Tenant::factory()->create([
            'name' => 'Broken Export',
            'subdomain' => 'broken-export',
            'status' => TenantStatus::INACTIVE,
            'suspended_at' => now()->subDays(8),
        ]);

        $this->actingAsPlatformAdmin();

        $response = $this->get('/admin/clinics/'.$clinic->id.'/export');
        $response->assertOk();

        $fail = true;
        DB::listen(function () use (&$fail): void {
            if (! $fail) {
                return;
            }

            $fail = false;
            throw new RuntimeException('Export stream failed.');
        });

        $level = ob_get_level();

        try {
            $response->streamedContent();
            $this->fail('The export stream was expected to fail.');
        } catch (RuntimeException $exception) {
            $this->assertSame('Export stream failed.', $exception->getMessage());
        } finally {
            while (ob_get_level() > $level) {
                ob_end_clean();
            }
        }

        $this->assertSame(0, AdminAuditLog::query()->where('action', 'clinic.exported')->count());
        $this->getJson('/admin/clinics/'.$clinic->id)
            ->assertOk()
            ->assertJsonPath('data.last_exported_at', null);

        $this->deleteJson('/admin/clinics/'.$clinic->id, [
            'confirm_name' => 'Broken Export',
            'admin_password' => 'password',
        ])->assertStatus(422)
            ->assertJsonPath('errors.blockers', ['export_required']);

        $this->assertDatabaseHas('tenants', ['id' => $clinic->id]);
    }

    public function test_clinic_user_cannot_export(): void
    {
        $user = $this->actingAsTenantUser();

        $this->get('/admin/clinics/'.$user->tenant_id.'/export')->assertForbidden();

        $this->assertSame(0, AdminAuditLog::query()->where('action', 'clinic.exported')->count());
    }
}
