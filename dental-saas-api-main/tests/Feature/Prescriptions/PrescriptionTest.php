<?php

namespace Tests\Feature\Prescriptions;

use App\Enums\AuditAction;
use App\Enums\UserRole;
use App\Models\AdminAuditLog;
use App\Models\AdminUser;
use App\Models\Appointment;
use App\Models\AuditLog;
use App\Models\Medicine;
use App\Models\Patient;
use App\Models\Prescription;
use App\Models\PrescriptionItem;
use App\Models\Tenant;
use App\Models\User;
use App\Support\Roles\ClinicPermissionCatalog;
use App\Support\Tenancy\CurrentTenant;
use Illuminate\Http\UploadedFile;
use Illuminate\Support\Facades\Storage;
use Illuminate\Validation\ValidationException;
use Laravel\Sanctum\Sanctum;
use RuntimeException;
use Tests\TestCase;

class PrescriptionTest extends TestCase
{
    protected function setUp(): void
    {
        parent::setUp();

        Storage::fake('media');
    }

    public function test_another_clinics_prescription_is_not_visible(): void
    {
        $tenantB = Tenant::factory()->create();
        app(CurrentTenant::class)->set($tenantB->id);
        $patient = Patient::factory()->create();
        $doctor = User::factory()->doctor()->create();
        $prescription = Prescription::factory()->create([
            'patient_id' => $patient->id,
            'doctor_id' => $doctor->id,
        ]);
        PrescriptionItem::factory()->create([
            'prescription_id' => $prescription->id,
            'name' => 'Secret',
        ]);

        $this->actingAsTenantUser();

        $this->getJson('/api/v1/patients/'.$patient->id.'/prescriptions')->assertNotFound();
        $this->getJson('/api/v1/prescriptions/'.$prescription->id)->assertNotFound();
        $this->putJson('/api/v1/prescriptions/'.$prescription->id, [
            'items' => [['name' => 'Hijacked']],
        ])->assertNotFound();
        $this->deleteJson('/api/v1/prescriptions/'.$prescription->id)->assertNotFound();
        $this->postJson('/api/v1/prescriptions/'.$prescription->id.'/image', [
            'image' => UploadedFile::fake()->image('rx.png'),
        ])->assertNotFound();

        $this->assertNotNull(Prescription::withoutGlobalScope('tenant')->find($prescription->id));
    }

    public function test_validation_requires_items_and_the_appointment_must_belong_to_the_patient(): void
    {
        $doctor = $this->actingAsTenantUser();
        $patient = Patient::factory()->create();
        $otherPatient = Patient::factory()->create();
        $otherAppointment = Appointment::factory()->create(['patient_id' => $otherPatient->id]);
        $url = '/api/v1/patients/'.$patient->id.'/prescriptions';

        $this->postJson($url, ['items' => []])
            ->assertUnprocessable()
            ->assertJsonValidationErrors(['items']);

        $this->postJson($url, [
            'items' => [['dose' => '500 mg']],
        ])->assertUnprocessable()
            ->assertJsonValidationErrors(['items.0.name']);

        $items = [];
        for ($i = 0; $i < 31; $i++) {
            $items[] = ['name' => 'Item '.$i];
        }

        $this->postJson($url, ['items' => $items])
            ->assertUnprocessable()
            ->assertJsonValidationErrors(['items']);

        $this->postJson($url, [
            'doctor_id' => $doctor->id,
            'items' => [['name' => 'Amoxicillin']],
        ])->assertUnprocessable()
            ->assertJsonValidationErrors(['doctor_id']);

        $this->postJson($url, [
            'appointment_id' => $otherAppointment->id,
            'items' => [['name' => 'Amoxicillin']],
        ])->assertUnprocessable()
            ->assertJsonValidationErrors(['appointment_id']);

        $otherTenant = Tenant::factory()->create();
        app(CurrentTenant::class)->set($otherTenant->id);
        $foreignAppointment = Appointment::factory()->create();
        app(CurrentTenant::class)->set($doctor->tenant_id);

        $this->postJson($url, [
            'appointment_id' => $foreignAppointment->id,
            'items' => [['name' => 'Amoxicillin']],
        ])->assertUnprocessable()
            ->assertJsonValidationErrors(['appointment_id']);

        $appointment = Appointment::factory()->create(['patient_id' => $patient->id]);

        $this->postJson($url, [
            'appointment_id' => $appointment->id,
            'notes' => 'After meals',
            'items' => [[
                'name' => '  Amoxicillin  ',
                'dose' => '500 mg',
            ]],
        ])->assertCreated()
            ->assertJsonPath('data.appointment_id', $appointment->id)
            ->assertJsonPath('data.notes', 'After meals')
            ->assertJsonPath('data.doctor_id', $doctor->id)
            ->assertJsonPath('data.doctor_name', $doctor->name)
            ->assertJsonPath('data.items.0.name', 'Amoxicillin')
            ->assertJsonPath('data.items.0.sort_order', 0)
            ->assertJsonPath('data.temporary_url', null);
    }

    public function test_a_medicine_from_another_clinic_is_rejected(): void
    {
        $doctor = $this->actingAsTenantUser();
        $patient = Patient::factory()->create();

        $otherTenant = Tenant::factory()->create();
        app(CurrentTenant::class)->set($otherTenant->id);
        $medicine = Medicine::factory()->create(['name' => 'Foreign']);
        app(CurrentTenant::class)->set($doctor->tenant_id);

        $this->postJson('/api/v1/patients/'.$patient->id.'/prescriptions', [
            'items' => [[
                'medicine_id' => $medicine->id,
                'name' => 'Foreign',
            ]],
        ])->assertUnprocessable()
            ->assertJsonValidationErrors(['items.0.medicine_id']);
    }

    public function test_item_snapshot_stays_when_the_medicine_changes(): void
    {
        $this->actingAsTenantUser();
        $patient = Patient::factory()->create();
        $medicine = Medicine::factory()->create([
            'name' => 'Amoxicillin',
            'default_dose' => '250 mg',
        ]);

        $id = $this->postJson('/api/v1/patients/'.$patient->id.'/prescriptions', [
            'items' => [[
                'medicine_id' => $medicine->id,
                'name' => 'Amoxicillin',
                'dose' => '250 mg',
                'frequency' => 'twice a day',
            ]],
        ])->assertCreated()->json('data.id');

        $this->putJson('/api/v1/medicines/'.$medicine->id, [
            'name' => 'Amox edited',
            'default_dose' => '1000 mg',
        ])->assertOk();

        $this->getJson('/api/v1/prescriptions/'.$id)
            ->assertOk()
            ->assertJsonPath('data.items.0.name', 'Amoxicillin')
            ->assertJsonPath('data.items.0.dose', '250 mg')
            ->assertJsonPath('data.items.0.medicine_id', $medicine->id);

        $this->assertSame('Amoxicillin', PrescriptionItem::query()->where('prescription_id', $id)->value('name'));
        $this->assertSame('250 mg', PrescriptionItem::query()->where('prescription_id', $id)->value('dose'));
    }

    public function test_item_failure_rolls_back_the_transaction(): void
    {
        $this->actingAsTenantUser();
        $patient = Patient::factory()->create();

        $id = $this->postJson('/api/v1/patients/'.$patient->id.'/prescriptions', [
            'items' => [['name' => 'Amoxicillin', 'dose' => '250 mg']],
        ])->assertCreated()->json('data.id');

        PrescriptionItem::creating(function (PrescriptionItem $item): void {
            if ($item->name === 'boom') {
                throw ValidationException::withMessages([
                    'items' => ['An item could not be saved.'],
                ]);
            }
        });

        $this->putJson('/api/v1/prescriptions/'.$id, [
            'items' => [
                ['name' => 'Kept'],
                ['name' => 'boom'],
            ],
        ])->assertUnprocessable();

        $this->assertSame(1, PrescriptionItem::query()->where('prescription_id', $id)->count());
        $this->assertSame('Amoxicillin', PrescriptionItem::query()->where('prescription_id', $id)->value('name'));

        $this->postJson('/api/v1/patients/'.$patient->id.'/prescriptions', [
            'items' => [['name' => 'boom']],
        ])->assertUnprocessable();

        $this->assertSame(1, Prescription::query()->count());
    }

    public function test_only_the_author_or_the_owner_can_change_a_prescription(): void
    {
        $tenant = Tenant::factory()->create();
        $author = $this->actingAsTenantUser($tenant, UserRole::DOCTOR);
        $patient = Patient::factory()->create();

        $id = $this->postJson('/api/v1/patients/'.$patient->id.'/prescriptions', [
            'items' => [['name' => 'Amoxicillin']],
        ])->assertCreated()
            ->assertJsonPath('data.doctor_id', $author->id)
            ->json('data.id');

        $this->actingAsTenantUser($tenant, UserRole::DOCTOR);

        $this->putJson('/api/v1/prescriptions/'.$id, [
            'items' => [['name' => 'Changed']],
        ])->assertForbidden();
        $this->deleteJson('/api/v1/prescriptions/'.$id)->assertForbidden();
        $this->postJson('/api/v1/prescriptions/'.$id.'/image', [
            'image' => UploadedFile::fake()->image('rx.png'),
        ])->assertForbidden();

        $this->assertSame('Amoxicillin', PrescriptionItem::query()->where('prescription_id', $id)->value('name'));
        $this->assertNull(Prescription::query()->findOrFail($id)->image_path);

        $this->actingAsTenantUser($tenant, UserRole::OWNER);

        $this->putJson('/api/v1/prescriptions/'.$id, [
            'items' => [['name' => 'Owner edit']],
        ])->assertOk()
            ->assertJsonPath('data.doctor_id', $author->id)
            ->assertJsonPath('data.items.0.name', 'Owner edit');

        $this->postJson('/api/v1/prescriptions/'.$id.'/image', [
            'image' => UploadedFile::fake()->image('rx.png'),
        ])->assertOk()
            ->assertJsonPath('data.doctor_id', $author->id);

        $this->deleteJson('/api/v1/prescriptions/'.$id)->assertOk();
        $this->assertNull(Prescription::query()->find($id));
    }

    public function test_permission_matrix_follows_clinic_role_overrides(): void
    {
        $tenant = Tenant::factory()->create();
        $patient = null;

        $this->actingAsTenantUser($tenant, UserRole::RECEPTIONIST);
        $patient = Patient::factory()->create();
        $this->getJson('/api/v1/patients/'.$patient->id.'/prescriptions')->assertOk();
        $this->postJson('/api/v1/patients/'.$patient->id.'/prescriptions', [
            'items' => [['name' => 'Denied']],
        ])->assertForbidden();

        $doctor = $this->actingAsTenantUser($tenant, UserRole::DOCTOR);
        $id = $this->postJson('/api/v1/patients/'.$patient->id.'/prescriptions', [
            'items' => [['name' => 'Amoxicillin']],
        ])->assertCreated()->json('data.id');

        $this->getJson('/api/v1/prescriptions/'.$id)->assertOk()
            ->assertJsonPath('data.items.0.name', 'Amoxicillin');

        $this->actingAsTenantUser($tenant, UserRole::RECEPTIONIST);
        $this->getJson('/api/v1/prescriptions/'.$id)->assertOk();
        $this->putJson('/api/v1/prescriptions/'.$id, [
            'items' => [['name' => 'Nope']],
        ])->assertForbidden();

        $this->actingAsTenantUser($tenant, UserRole::OWNER);
        $doctorPermissions = ClinicPermissionCatalog::baseline()['doctor'];
        $doctorPermissions['prescription:write'] = false;
        $this->putJson('/api/v1/role-permissions/doctor', [
            'permissions' => $doctorPermissions,
        ])->assertOk();

        Sanctum::actingAs($doctor);
        app(CurrentTenant::class)->set($tenant->id);
        $this->getJson('/api/v1/prescriptions/'.$id)->assertOk();
        $this->postJson('/api/v1/patients/'.$patient->id.'/prescriptions', [
            'items' => [['name' => 'After revoke']],
        ])->assertForbidden();
        $this->putJson('/api/v1/prescriptions/'.$id, [
            'items' => [['name' => 'After revoke']],
        ])->assertForbidden();

        $receptionist = $this->actingAsTenantUser($tenant, UserRole::RECEPTIONIST);
        $this->actingAsTenantUser($tenant, UserRole::OWNER);
        $receptionistPermissions = ClinicPermissionCatalog::baseline()['receptionist'];
        $receptionistPermissions['prescription:view'] = false;
        $this->putJson('/api/v1/role-permissions/receptionist', [
            'permissions' => $receptionistPermissions,
        ])->assertOk();

        Sanctum::actingAs($receptionist);
        app(CurrentTenant::class)->set($tenant->id);
        $this->getJson('/api/v1/patients/'.$patient->id.'/prescriptions')->assertForbidden();
        $this->getJson('/api/v1/clinic/prescription-template')->assertForbidden();

        $this->actingAsTenantUser($tenant, UserRole::OWNER);
        $receptionistPermissions['prescription:view'] = true;
        $receptionistPermissions['prescription:write'] = true;
        $this->putJson('/api/v1/role-permissions/receptionist', [
            'permissions' => $receptionistPermissions,
        ])->assertOk();

        Sanctum::actingAs($receptionist);
        app(CurrentTenant::class)->set($tenant->id);
        $ownId = $this->postJson('/api/v1/patients/'.$patient->id.'/prescriptions', [
            'items' => [['name' => 'Receptionist rx']],
        ])->assertCreated()->json('data.id');

        $this->putJson('/api/v1/prescriptions/'.$ownId, [
            'items' => [['name' => 'Receptionist edit']],
        ])->assertOk();
        $this->putJson('/api/v1/prescriptions/'.$id, [
            'items' => [['name' => 'Still no']],
        ])->assertForbidden();
    }

    public function test_update_replaces_items_and_writes_an_items_audit_snapshot(): void
    {
        $user = $this->actingAsTenantUser();
        $patient = Patient::factory()->create();

        $id = $this->postJson('/api/v1/patients/'.$patient->id.'/prescriptions', [
            'items' => [
                ['name' => 'Amoxicillin', 'dose' => '250 mg'],
                ['name' => 'Ibuprofen'],
            ],
        ])->assertCreated()->json('data.id');

        $this->assertDatabaseHas('audit_logs', [
            'auditable_id' => $id,
            'action' => AuditAction::CREATED->value,
            'auditable_type' => (new Prescription)->getMorphClass(),
        ]);

        $listed = collect($this->getJson('/api/v1/patients/'.$patient->id.'/prescriptions')
            ->assertOk()
            ->json('data.items'))->pluck('id');
        $this->assertTrue($listed->contains($id));

        $this->putJson('/api/v1/prescriptions/'.$id, [
            'items' => [
                ['name' => 'Metronidazole', 'dose' => '400 mg'],
            ],
        ])->assertOk()
            ->assertJsonPath('data.items.0.name', 'Metronidazole')
            ->assertJsonPath('data.items.0.sort_order', 0)
            ->assertJsonMissing(['name' => 'Ibuprofen']);

        $this->assertSame(1, PrescriptionItem::query()->where('prescription_id', $id)->count());

        $log = AuditLog::query()
            ->where('auditable_id', $id)
            ->where('action', AuditAction::UPDATED)
            ->get()
            ->first(function (AuditLog $entry): bool {
                return is_array($entry->new_values) && array_key_exists('items', $entry->new_values);
            });

        $this->assertNotNull($log);
        $this->assertSame($user->id, $log->user_id);
        $this->assertSame('Amoxicillin', $log->old_values['items'][0]['name']);
        $this->assertSame('Ibuprofen', $log->old_values['items'][1]['name']);
        $this->assertSame('Metronidazole', $log->new_values['items'][0]['name']);
        $this->assertSame('400 mg', $log->new_values['items'][0]['dose']);
    }

    public function test_image_upload_replaces_the_file_only_after_success_and_delete_removes_it(): void
    {
        $this->actingAsTenantUser();
        $patient = Patient::factory()->create();

        $id = $this->postJson('/api/v1/patients/'.$patient->id.'/prescriptions', [
            'items' => [['name' => 'Amoxicillin']],
        ])->assertCreated()->json('data.id');

        $this->postJson('/api/v1/prescriptions/'.$id.'/image', [
            'image' => UploadedFile::fake()->create('notes.png', 20, 'text/plain'),
        ])->assertUnprocessable()
            ->assertJsonValidationErrors(['image']);

        $this->postJson('/api/v1/prescriptions/'.$id.'/image', [
            'image' => UploadedFile::fake()->image('rx.jpg'),
        ])->assertUnprocessable()
            ->assertJsonValidationErrors(['image']);

        $this->postJson('/api/v1/prescriptions/'.$id.'/image', [
            'image' => UploadedFile::fake()->create('rx.png', 5121, 'image/png'),
        ])->assertUnprocessable()
            ->assertJsonValidationErrors(['image']);

        $this->postJson('/api/v1/prescriptions/'.$id.'/image', [
            'image' => UploadedFile::fake()->image('rx.png'),
        ])->assertOk();

        $first = Prescription::query()->findOrFail($id)->image_path;
        $this->assertIsString($first);
        $this->assertMatchesRegularExpression(
            '#^prescriptions/'.$patient->tenant_id.'/'.$patient->id.'/[0-9a-f-]{36}\.png$#',
            $first,
        );
        Storage::disk('media')->assertExists($first);

        $shown = $this->getJson('/api/v1/prescriptions/'.$id)->assertOk();
        $this->assertIsString($shown->json('data.temporary_url'));
        $this->assertStringStartsWith('http', (string) $shown->json('data.temporary_url'));

        Prescription::updating(function (): void {
            throw new RuntimeException('update failed');
        });

        $this->postJson('/api/v1/prescriptions/'.$id.'/image', [
            'image' => UploadedFile::fake()->image('replacement.png'),
        ])->assertStatus(500);

        $this->assertSame($first, Prescription::query()->findOrFail($id)->image_path);
        Storage::disk('media')->assertExists($first);
        $this->assertCount(1, Storage::disk('media')->allFiles('prescriptions/'.$patient->tenant_id.'/'.$patient->id));

        Prescription::flushEventListeners();
        Prescription::clearBootedModels();

        $this->postJson('/api/v1/prescriptions/'.$id.'/image', [
            'image' => UploadedFile::fake()->image('replacement.png'),
        ])->assertOk();

        $second = Prescription::query()->findOrFail($id)->image_path;
        $this->assertIsString($second);
        $this->assertNotSame($first, $second);
        Storage::disk('media')->assertMissing($first);
        Storage::disk('media')->assertExists($second);

        $this->deleteJson('/api/v1/prescriptions/'.$id)->assertOk();
        Storage::disk('media')->assertMissing($second);
        $this->assertDatabaseMissing('prescriptions', ['id' => $id]);
        $this->assertDatabaseMissing('prescription_items', ['prescription_id' => $id]);
    }

    public function test_admin_letterhead_and_layout_are_returned_to_the_clinic(): void
    {
        $tenant = Tenant::factory()->create();
        $admin = AdminUser::factory()->create();
        Sanctum::actingAs($admin, ['*']);

        $this->putJson('/admin/tenants/'.$tenant->id.'/prescription-template', [])
            ->assertUnprocessable()
            ->assertJsonValidationErrors(['letterhead', 'layout']);

        $this->putJson('/admin/tenants/'.$tenant->id.'/prescription-template', [
            'letterhead' => UploadedFile::fake()->create('logo.svg', 20, 'image/svg+xml'),
            'layout' => ['top' => 10, 'left' => 10, 'width' => 80, 'height' => 70],
        ])->assertUnprocessable()
            ->assertJsonValidationErrors(['letterhead']);

        $this->putJson('/admin/tenants/'.$tenant->id.'/prescription-template', [
            'letterhead' => UploadedFile::fake()->image('letterhead.png'),
            'layout' => ['top' => 10, 'left' => 30, 'width' => 80, 'height' => 70],
        ])->assertUnprocessable()
            ->assertJsonValidationErrors(['layout.width']);

        $this->putJson('/admin/tenants/'.$tenant->id.'/prescription-template', [
            'letterhead' => UploadedFile::fake()->image('letterhead.png'),
            'layout' => ['top' => 40, 'left' => 10, 'width' => 80, 'height' => 70],
        ])->assertUnprocessable()
            ->assertJsonValidationErrors(['layout.height']);

        $this->putJson('/admin/tenants/'.$tenant->id.'/prescription-template', [
            'letterhead' => UploadedFile::fake()->image('letterhead.png'),
            'layout' => ['top' => 10, 'left' => 5, 'width' => 90, 'height' => 80],
        ])->assertOk()
            ->assertJsonPath('data.layout.top', 10)
            ->assertJsonPath('data.layout.left', 5)
            ->assertJsonPath('data.layout.width', 90)
            ->assertJsonPath('data.layout.height', 80);

        $first = $tenant->fresh()->prescription_letterhead_path;
        $this->assertIsString($first);
        Storage::disk('media')->assertExists($first);
        $this->assertNotNull($this->putJson('/admin/tenants/'.$tenant->id.'/prescription-template', [
            'letterhead' => UploadedFile::fake()->image('letterhead.jpg'),
            'layout' => json_encode(['top' => 0, 'left' => 0, 'width' => 100, 'height' => 100]),
        ])->assertOk()->json('data.temporary_url'));

        $second = $tenant->fresh()->prescription_letterhead_path;
        $this->assertIsString($second);
        $this->assertNotSame($first, $second);
        $this->assertStringEndsWith('.jpg', $second);
        Storage::disk('media')->assertMissing($first);
        Storage::disk('media')->assertExists($second);

        $doctor = $this->actingAsTenantUser($tenant, UserRole::DOCTOR);
        $this->putJson('/admin/tenants/'.$tenant->id.'/prescription-template', [
            'letterhead' => UploadedFile::fake()->image('letterhead.png'),
            'layout' => ['top' => 0, 'left' => 0, 'width' => 100, 'height' => 100],
        ])->assertForbidden();

        Sanctum::actingAs($doctor);
        app(CurrentTenant::class)->set($tenant->id);

        $template = $this->getJson('/api/v1/clinic/prescription-template')->assertOk();
        $this->assertIsString($template->json('data.temporary_url'));
        $this->assertStringStartsWith('http', (string) $template->json('data.temporary_url'));
        $this->assertSame(0, $template->json('data.layout.top'));
        $this->assertSame(100, $template->json('data.layout.width'));

        $other = Tenant::factory()->create();
        $this->actingAsTenantUser($other, UserRole::RECEPTIONIST);
        $this->getJson('/api/v1/clinic/prescription-template')->assertOk()
            ->assertJsonPath('data.temporary_url', null)
            ->assertJsonPath('data.layout', null);
    }

    public function test_prescription_layout_keeps_optional_name_and_date_slots(): void
    {
        $tenant = Tenant::factory()->create();
        $admin = AdminUser::factory()->create();
        Sanctum::actingAs($admin, ['*']);

        $content = ['top' => 20, 'left' => 10, 'width' => 80, 'height' => 60];

        $this->putJson('/admin/tenants/'.$tenant->id.'/prescription-template', [
            'letterhead' => UploadedFile::fake()->image('letterhead.png'),
            'layout' => $content + [
                'name' => ['top' => 8, 'left' => 12],
            ],
        ])->assertUnprocessable()
            ->assertJsonValidationErrors(['layout.name.width']);

        $this->putJson('/admin/tenants/'.$tenant->id.'/prescription-template', [
            'letterhead' => UploadedFile::fake()->image('letterhead.png'),
            'layout' => $content + [
                'date' => ['top' => 8, 'left' => 70, 'width' => 40],
            ],
        ])->assertUnprocessable()
            ->assertJsonValidationErrors(['layout.date.width']);

        $saved = $this->putJson('/admin/tenants/'.$tenant->id.'/prescription-template', [
            'letterhead' => UploadedFile::fake()->image('letterhead.png'),
            'layout' => $content + [
                'name' => ['top' => 8, 'left' => 12, 'width' => 40, 'height' => 10],
                'date' => ['top' => 8, 'left' => 60, 'width' => 30],
                'unknown' => 'drop-me',
            ],
        ])->assertOk()
            ->assertJsonPath('data.layout.top', 20)
            ->assertJsonPath('data.layout.name.top', 8)
            ->assertJsonPath('data.layout.name.left', 12)
            ->assertJsonPath('data.layout.name.width', 40)
            ->assertJsonPath('data.layout.date.left', 60)
            ->assertJsonPath('data.layout.date.width', 30);

        $layout = $saved->json('data.layout');
        $this->assertIsArray($layout);
        $this->assertSame(['top', 'left', 'width', 'height', 'name', 'date'], array_keys($layout));
        $this->assertSame(['top', 'left', 'width'], array_keys($layout['name']));
        $this->assertSame(['top', 'left', 'width'], array_keys($layout['date']));

        $withoutSlots = $this->putJson('/admin/tenants/'.$tenant->id.'/prescription-template', [
            'letterhead' => UploadedFile::fake()->image('letterhead.png'),
            'layout' => ['top' => 10, 'left' => 5, 'width' => 90, 'height' => 80],
        ])->assertOk()
            ->assertJsonPath('data.layout.top', 10)
            ->assertJsonPath('data.layout.height', 80);

        $plain = $withoutSlots->json('data.layout');
        $this->assertIsArray($plain);
        $this->assertSame(['top', 'left', 'width', 'height'], array_keys($plain));

        $encoded = $this->putJson('/admin/tenants/'.$tenant->id.'/prescription-template', [
            'letterhead' => UploadedFile::fake()->image('letterhead.png'),
            'layout' => json_encode([
                'top' => 15,
                'left' => 10,
                'width' => 70,
                'height' => 50,
                'name' => ['top' => 4, 'left' => 10, 'width' => 35],
                'date' => ['top' => 4, 'left' => 55, 'width' => 30],
                'extra' => true,
            ]),
        ])->assertOk()
            ->assertJsonPath('data.layout.name.width', 35)
            ->assertJsonPath('data.layout.date.left', 55);

        $fromJson = $encoded->json('data.layout');
        $this->assertIsArray($fromJson);
        $this->assertArrayNotHasKey('extra', $fromJson);

        $doctor = $this->actingAsTenantUser($tenant, UserRole::DOCTOR);
        Sanctum::actingAs($doctor);
        app(CurrentTenant::class)->set($tenant->id);

        $this->getJson('/api/v1/clinic/prescription-template')->assertOk()
            ->assertJsonPath('data.layout.name.top', 4)
            ->assertJsonPath('data.layout.name.width', 35)
            ->assertJsonPath('data.layout.date.width', 30)
            ->assertJsonPath('data.layout.top', 15);
    }

    public function test_name_slot_that_extends_past_the_letterhead_is_rejected(): void
    {
        $tenant = Tenant::factory()->create();
        Sanctum::actingAs(AdminUser::factory()->create(), ['*']);

        $this->putJson('/admin/tenants/'.$tenant->id.'/prescription-template', [
            'letterhead' => UploadedFile::fake()->image('letterhead.png'),
            'layout' => [
                'top' => 10,
                'left' => 10,
                'width' => 80,
                'height' => 70,
                'name' => ['top' => 8, 'left' => 70, 'width' => 40],
            ],
        ])->assertUnprocessable()
            ->assertJsonValidationErrors(['layout.name.width']);
    }

    public function test_date_slot_above_the_letterhead_is_rejected(): void
    {
        $tenant = Tenant::factory()->create();
        Sanctum::actingAs(AdminUser::factory()->create(), ['*']);

        $this->putJson('/admin/tenants/'.$tenant->id.'/prescription-template', [
            'letterhead' => UploadedFile::fake()->image('letterhead.png'),
            'layout' => [
                'top' => 10,
                'left' => 10,
                'width' => 80,
                'height' => 70,
                'date' => ['top' => 101, 'left' => 10, 'width' => 30],
            ],
        ])->assertUnprocessable()
            ->assertJsonValidationErrors(['layout.date.top']);
    }

    public function test_layout_only_update_keeps_the_existing_letterhead(): void
    {
        $tenant = Tenant::factory()->create();
        Sanctum::actingAs(AdminUser::factory()->create(), ['*']);

        $this->putJson('/admin/tenants/'.$tenant->id.'/prescription-template', [
            'letterhead' => UploadedFile::fake()->image('letterhead.png'),
            'layout' => ['top' => 10, 'left' => 5, 'width' => 90, 'height' => 80],
        ])->assertOk();

        $path = $tenant->fresh()->prescription_letterhead_path;
        $this->assertIsString($path);

        $this->putJson('/admin/tenants/'.$tenant->id.'/prescription-template', [
            'layout' => ['top' => 18, 'left' => 12, 'width' => 70, 'height' => 60],
        ])->assertOk()
            ->assertJsonPath('data.layout.top', 18)
            ->assertJsonPath('data.layout.left', 12)
            ->assertJsonPath('data.layout.width', 70)
            ->assertJsonPath('data.layout.height', 60);

        $fresh = $tenant->fresh();
        $this->assertSame($path, $fresh->prescription_letterhead_path);
        $this->assertSame(18, $fresh->prescription_layout['top'] ?? null);
        $this->assertSame(60, $fresh->prescription_layout['height'] ?? null);
    }

    public function test_layout_only_update_requires_a_letterhead_when_none_is_stored(): void
    {
        $tenant = Tenant::factory()->create();
        Sanctum::actingAs(AdminUser::factory()->create(), ['*']);

        $this->putJson('/admin/tenants/'.$tenant->id.'/prescription-template', [
            'layout' => ['top' => 10, 'left' => 5, 'width' => 90, 'height' => 80],
        ])->assertUnprocessable()
            ->assertJsonValidationErrors(['letterhead']);

        $this->assertNull($tenant->fresh()->prescription_letterhead_path);
    }

    public function test_letterhead_update_writes_one_admin_audit_row(): void
    {
        $tenant = Tenant::factory()->create();
        $admin = AdminUser::factory()->create();
        Sanctum::actingAs($admin, ['*']);

        $this->putJson('/admin/tenants/'.$tenant->id.'/prescription-template', [
            'letterhead' => UploadedFile::fake()->image('letterhead.png'),
            'layout' => ['top' => 10, 'left' => 5, 'width' => 90, 'height' => 80],
        ])->assertOk();

        $logs = AdminAuditLog::query()->where('action', 'letterhead.updated')->get();
        $this->assertCount(1, $logs);
        $log = $logs->first();
        $this->assertNotNull($log);
        $this->assertSame($admin->id, $log->admin_user_id);
        $this->assertSame(
            ['prescription_letterhead_path' => $tenant->fresh()->prescription_letterhead_path],
            $log->after_values,
        );
    }

    public function test_admin_can_read_a_saved_prescription_template_and_a_doctor_cannot(): void
    {
        $tenant = Tenant::factory()->create();
        Sanctum::actingAs(AdminUser::factory()->create(), ['*']);

        $this->putJson('/admin/tenants/'.$tenant->id.'/prescription-template', [
            'letterhead' => UploadedFile::fake()->image('letterhead.png'),
            'layout' => ['top' => 12, 'left' => 8, 'width' => 70, 'height' => 60],
        ])->assertOk();

        $shown = $this->getJson('/admin/tenants/'.$tenant->id.'/prescription-template')->assertOk();
        $this->assertIsString($shown->json('data.temporary_url'));
        $this->assertStringStartsWith('http', (string) $shown->json('data.temporary_url'));
        $this->assertSame(12, $shown->json('data.layout.top'));
        $this->assertSame(8, $shown->json('data.layout.left'));
        $this->assertSame(70, $shown->json('data.layout.width'));
        $this->assertSame(60, $shown->json('data.layout.height'));

        $this->actingAsTenantUser($tenant, UserRole::DOCTOR);
        $this->getJson('/admin/tenants/'.$tenant->id.'/prescription-template')->assertForbidden();
    }

    public function test_multipart_post_with_put_method_spoof_saves_the_layout(): void
    {
        $tenant = Tenant::factory()->create();
        Sanctum::actingAs(AdminUser::factory()->create(), ['*']);

        $this->post('/admin/tenants/'.$tenant->id.'/prescription-template', [
            '_method' => 'PUT',
            'letterhead' => UploadedFile::fake()->image('letterhead.png'),
            'layout' => json_encode(['top' => 14, 'left' => 6, 'width' => 80, 'height' => 70]),
        ], ['Accept' => 'application/json'])
            ->assertOk()
            ->assertJsonPath('data.layout.top', 14)
            ->assertJsonPath('data.layout.left', 6)
            ->assertJsonPath('data.layout.width', 80)
            ->assertJsonPath('data.layout.height', 70);

        $this->assertSame(14, $tenant->fresh()->prescription_layout['top'] ?? null);
        $this->assertSame(70, $tenant->fresh()->prescription_layout['height'] ?? null);
    }
}
