<?php

namespace Tests\Feature\ToothNotes;

use App\Enums\AuditAction;
use App\Enums\TreatmentScope;
use App\Enums\UserRole;
use App\Models\Patient;
use App\Models\PatientTreatment;
use App\Models\PatientTreatmentTooth;
use App\Models\Tenant;
use App\Models\ToothNote;
use App\Models\TreatmentTemplate;
use Illuminate\Support\Carbon;
use Tests\TestCase;

class ToothNoteTest extends TestCase
{
    protected function tearDown(): void
    {
        Carbon::setTestNow();

        parent::tearDown();
    }

    public function test_lists_notes_newest_first(): void
    {
        $doctor = $this->actingAsTenantUser(role: UserRole::DOCTOR);
        $patient = Patient::factory()->create();
        $other = Patient::factory()->create();
        $molar = $this->toothRow($patient, '21');
        $incisor = $this->toothRow($patient, '11');
        $otherTooth = $this->toothRow($other, '11');

        Carbon::setTestNow('2026-10-28 10:00:00');
        $this->postJson($this->notesUrl($patient), [
            'patient_treatment_tooth_id' => $molar->id,
            'body' => 'molar',
        ])->assertCreated();

        Carbon::setTestNow('2026-10-28 10:01:00');
        $first = $this->postJson($this->notesUrl($patient), [
            'patient_treatment_tooth_id' => $incisor->id,
            'body' => 'first',
        ])->assertCreated()->json('data.id');

        Carbon::setTestNow('2026-10-28 10:02:00');
        $second = $this->postJson($this->notesUrl($patient), [
            'patient_treatment_tooth_id' => $incisor->id,
            'body' => 'second',
        ])->assertCreated()->json('data.id');

        $this->postJson($this->notesUrl($other), [
            'patient_treatment_tooth_id' => $otherTooth->id,
            'body' => 'other patient',
        ])->assertCreated();

        Carbon::setTestNow();

        $this->getJson($this->notesUrl($patient))
            ->assertOk()
            ->assertJsonCount(3, 'data')
            ->assertJsonPath('data.0.id', $second)
            ->assertJsonPath('data.0.body', 'second')
            ->assertJsonPath('data.0.created_by.id', $doctor->id)
            ->assertJsonPath('data.0.created_by.name', $doctor->name)
            ->assertJsonPath('data.1.id', $first);
    }

    public function test_create_records_the_author_and_ignores_a_client_created_by(): void
    {
        $tenant = Tenant::factory()->create();
        $author = $this->actingAsTenantUser($tenant, UserRole::DOCTOR);
        $patient = Patient::factory()->create();
        $tooth = $this->toothRow($patient, '16');

        $id = $this->postJson($this->notesUrl($patient), [
            'patient_treatment_tooth_id' => $tooth->id,
            'tooth_number' => '99',
            'body' => 'Initial note',
            'created_by' => '00000000-0000-0000-0000-000000000000',
        ])->assertCreated()
            ->assertJsonPath('data.patient_treatment_tooth_id', $tooth->id)
            ->assertJsonPath('data.tooth_number', '16')
            ->assertJsonPath('data.body', 'Initial note')
            ->assertJsonPath('data.created_by.id', $author->id)
            ->assertJsonPath('data.created_by.name', $author->name)
            ->assertJsonPath('data.can_delete', true)
            ->json('data.id');

        $this->assertDatabaseHas('tooth_notes', [
            'id' => $id,
            'patient_treatment_tooth_id' => $tooth->id,
            'tooth_number' => '16',
            'body' => 'Initial note',
            'created_by' => $author->id,
        ]);
    }

    public function test_owner_can_delete_another_users_note_and_a_doctor_cannot(): void
    {
        $tenant = Tenant::factory()->create();
        $this->actingAsTenantUser($tenant, UserRole::DOCTOR);
        $patient = Patient::factory()->create();
        $tooth = $this->toothRow($patient, '36');

        $id = $this->postJson($this->notesUrl($patient), [
            'patient_treatment_tooth_id' => $tooth->id,
            'body' => 'Keep until the owner removes it',
        ])->assertCreated()->json('data.id');

        $this->actingAsTenantUser($tenant, UserRole::DOCTOR);
        $this->deleteJson("/api/v1/tooth-notes/{$id}")->assertForbidden();

        $this->actingAsTenantUser($tenant, UserRole::OWNER);
        $this->getJson($this->notesUrl($patient))
            ->assertOk()
            ->assertJsonPath('data.0.can_delete', true);

        $this->deleteJson("/api/v1/tooth-notes/{$id}")
            ->assertOk();

        $this->assertDatabaseMissing('tooth_notes', ['id' => $id]);
    }

    public function test_receptionist_cannot_view_or_create_tooth_notes(): void
    {
        $this->actingAsTenantUser(role: UserRole::RECEPTIONIST);
        $patient = Patient::factory()->create();

        $this->getJson($this->notesUrl($patient))->assertForbidden();
        $this->postJson($this->notesUrl($patient), [
            'patient_treatment_tooth_id' => '00000000-0000-0000-0000-000000000000',
            'body' => 'Should not be stored',
        ])->assertForbidden();

        $this->assertDatabaseCount('tooth_notes', 0);
    }

    public function test_notes_are_isolated_by_tenant(): void
    {
        $tenantA = Tenant::factory()->create();
        $this->actingAsTenantUser($tenantA, UserRole::DOCTOR);
        $patientA = Patient::factory()->create();
        $toothA = $this->toothRow($patientA, '11');

        $id = $this->postJson($this->notesUrl($patientA), [
            'patient_treatment_tooth_id' => $toothA->id,
            'body' => 'Clinic A',
        ])->assertCreated()->json('data.id');

        $tenantB = Tenant::factory()->create();
        $this->actingAsTenantUser($tenantB, UserRole::DOCTOR);
        $patientB = Patient::factory()->create();

        $this->getJson($this->notesUrl($patientA))->assertNotFound();
        $this->deleteJson("/api/v1/tooth-notes/{$id}")->assertNotFound();
        $this->getJson($this->notesUrl($patientB))
            ->assertOk()
            ->assertJsonPath('data', []);

        $this->assertDatabaseHas('tooth_notes', [
            'id' => $id,
            'body' => 'Clinic A',
        ]);
    }

    public function test_rejects_another_patients_tooth_row(): void
    {
        $this->actingAsTenantUser(role: UserRole::DOCTOR);
        $patient = Patient::factory()->create();
        $other = Patient::factory()->create();
        $otherTooth = $this->toothRow($other, '16');

        $this->postJson($this->notesUrl($patient), [
            'patient_treatment_tooth_id' => $otherTooth->id,
            'body' => 'Wrong patient',
        ])->assertUnprocessable()
            ->assertJsonValidationErrors(['patient_treatment_tooth_id']);

        $this->assertDatabaseCount('tooth_notes', 0);
    }

    public function test_rejects_another_tenants_tooth_row(): void
    {
        $tenantA = Tenant::factory()->create();
        $this->actingAsTenantUser($tenantA, UserRole::DOCTOR);
        $patientA = Patient::factory()->create();
        $toothA = $this->toothRow($patientA, '16');

        $tenantB = Tenant::factory()->create();
        $this->actingAsTenantUser($tenantB, UserRole::DOCTOR);
        $patientB = Patient::factory()->create();

        $this->postJson($this->notesUrl($patientB), [
            'patient_treatment_tooth_id' => $toothA->id,
            'body' => 'Wrong clinic',
        ])->assertUnprocessable()
            ->assertJsonValidationErrors(['patient_treatment_tooth_id']);

        $this->assertDatabaseCount('tooth_notes', 0);
    }

    public function test_removing_a_planned_tooth_deletes_its_notes(): void
    {
        $this->actingAsTenantUser(role: UserRole::DOCTOR);
        $patient = Patient::factory()->create();
        [$kept, $removed] = $this->toothRows($patient, ['16', '26']);

        $keptNote = $this->postJson($this->notesUrl($patient), [
            'patient_treatment_tooth_id' => $kept->id,
            'body' => 'Stays',
        ])->assertCreated()->json('data.id');
        $removedNote = $this->postJson($this->notesUrl($patient), [
            'patient_treatment_tooth_id' => $removed->id,
            'body' => 'Goes with the tooth',
        ])->assertCreated()->json('data.id');

        $this->putJson("/api/v1/patient-treatments/{$kept->patient_treatment_id}", [
            'tooth_numbers' => ['16'],
        ])->assertOk();

        $this->assertDatabaseMissing('patient_treatment_teeth', ['id' => $removed->id]);
        $this->assertDatabaseMissing('tooth_notes', ['id' => $removedNote]);
        $this->assertDatabaseHas('tooth_notes', ['id' => $keptNote, 'body' => 'Stays']);
    }

    public function test_deleting_a_planned_treatment_deletes_its_notes(): void
    {
        $this->actingAsTenantUser(role: UserRole::DOCTOR);
        $patient = Patient::factory()->create();
        $tooth = $this->toothRow($patient, '16');

        $noteId = $this->postJson($this->notesUrl($patient), [
            'patient_treatment_tooth_id' => $tooth->id,
            'body' => 'Goes with the treatment',
        ])->assertCreated()->json('data.id');

        $this->deleteJson("/api/v1/patient-treatments/{$tooth->patient_treatment_id}")
            ->assertOk();

        $this->assertDatabaseMissing('patient_treatments', ['id' => $tooth->patient_treatment_id]);
        $this->assertDatabaseMissing('patient_treatment_teeth', ['id' => $tooth->id]);
        $this->assertDatabaseMissing('tooth_notes', ['id' => $noteId]);
    }

    public function test_rejects_invalid_tooth_row_and_empty_body(): void
    {
        $this->actingAsTenantUser(role: UserRole::DOCTOR);
        $patient = Patient::factory()->create();
        $tooth = $this->toothRow($patient, '11');

        $this->postJson($this->notesUrl($patient), [
            'patient_treatment_tooth_id' => '00000000-0000-0000-0000-000000000000',
            'body' => 'Missing tooth',
        ])->assertUnprocessable()
            ->assertJsonValidationErrors(['patient_treatment_tooth_id']);

        $this->postJson($this->notesUrl($patient), [
            'patient_treatment_tooth_id' => $tooth->id,
            'body' => '',
        ])->assertUnprocessable()
            ->assertJsonValidationErrors(['body']);

        $this->postJson($this->notesUrl($patient), [
            'patient_treatment_tooth_id' => $tooth->id,
            'body' => '   ',
        ])->assertUnprocessable()
            ->assertJsonValidationErrors(['body']);

        $this->assertDatabaseCount('tooth_notes', 0);
    }

    public function test_create_and_delete_write_audit_log_rows(): void
    {
        $this->actingAsTenantUser(role: UserRole::DOCTOR);
        $patient = Patient::factory()->create();
        $tooth = $this->toothRow($patient, '46');

        $id = $this->postJson($this->notesUrl($patient), [
            'patient_treatment_tooth_id' => $tooth->id,
            'body' => 'Audit me',
        ])->assertCreated()->json('data.id');

        $this->assertDatabaseHas('audit_logs', [
            'auditable_id' => $id,
            'auditable_type' => (new ToothNote)->getMorphClass(),
            'action' => AuditAction::CREATED->value,
        ]);

        $this->deleteJson("/api/v1/tooth-notes/{$id}")->assertOk();

        $this->assertDatabaseHas('audit_logs', [
            'auditable_id' => $id,
            'auditable_type' => (new ToothNote)->getMorphClass(),
            'action' => AuditAction::DELETED->value,
        ]);
    }

    private function notesUrl(Patient $patient): string
    {
        return "/api/v1/patients/{$patient->id}/tooth-notes";
    }

    private function toothRow(Patient $patient, string $toothNumber): PatientTreatmentTooth
    {
        return $this->toothRows($patient, [$toothNumber])[0];
    }

    /**
     * @param  list<string>  $toothNumbers
     * @return list<PatientTreatmentTooth>
     */
    private function toothRows(Patient $patient, array $toothNumbers): array
    {
        $template = TreatmentTemplate::query()->create([
            'name_ar' => 'علاج',
            'name_en' => 'Clinical '.uniqid(),
            'category' => 'medical',
            'scope' => TreatmentScope::TOOTH,
            'default_price' => 100,
            'estimated_duration_minutes' => 30,
            'is_active' => true,
        ]);

        $treatmentId = $this->postJson('/api/v1/patient-treatments', [
            'patient_id' => $patient->id,
            'treatment_template_id' => $template->id,
            'tooth_numbers' => $toothNumbers,
        ])->assertCreated()->json('data.id');

        $this->assertNotNull(PatientTreatment::query()->find($treatmentId));

        $byNumber = PatientTreatmentTooth::query()
            ->where('patient_treatment_id', $treatmentId)
            ->get()
            ->keyBy(fn (PatientTreatmentTooth $tooth) => (string) $tooth->tooth_number);

        return array_map(
            fn (string $number) => $byNumber->get($number) ?? throw new \RuntimeException("Missing tooth {$number}"),
            $toothNumbers
        );
    }
}
