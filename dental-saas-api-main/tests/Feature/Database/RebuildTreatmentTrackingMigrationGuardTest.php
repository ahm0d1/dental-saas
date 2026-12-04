<?php

namespace Tests\Feature\Database;

use App\Enums\UserRole;
use App\Models\InvoiceItem;
use App\Models\Patient;
use App\Models\PatientTreatment;
use App\Models\PatientTreatmentTooth;
use App\Models\Tenant;
use App\Models\User;
use App\Support\Tenancy\CurrentTenant;
use Illuminate\Support\Facades\Schema;
use Laravel\Sanctum\Sanctum;
use RuntimeException;
use Tests\TestCase;

/**
 * The 2026-09-24 migration wipes every patient treatment. On an empty database it runs as before
 * (every test run migrates a fresh one); with treatments present it must refuse and change nothing.
 */
class RebuildTreatmentTrackingMigrationGuardTest extends TestCase
{
    private const MIGRATION = 'migrations/2026_09_24_120000_rebuild_treatment_tracking_schema.php';

    public function test_up_refuses_to_wipe_existing_treatments(): void
    {
        $treatment = $this->createTreatment();
        $lines = InvoiceItem::query()->where('patient_treatment_id', $treatment->id)->count();
        $this->assertGreaterThan(0, $lines);

        try {
            $this->migration()->up();
            $this->fail('up() ran over existing treatments.');
        } catch (RuntimeException $exception) {
            $this->assertStringContainsString('patient_treatments: 1', $exception->getMessage());
            $this->assertStringContainsString('treatment invoice lines: '.$lines, $exception->getMessage());
        }

        $this->assertTrue(PatientTreatment::query()->whereKey($treatment->id)->exists());
        $this->assertSame($lines, InvoiceItem::query()->where('patient_treatment_id', $treatment->id)->count());
    }

    public function test_down_refuses_to_drop_tables_that_hold_rows(): void
    {
        $treatment = $this->createTreatment();
        $this->assertTrue(PatientTreatmentTooth::query()->where('patient_treatment_id', $treatment->id)->exists());

        try {
            $this->migration()->down();
            $this->fail('down() dropped tables that hold rows.');
        } catch (RuntimeException $exception) {
            $this->assertStringContainsString('patient_treatment_teeth: 1', $exception->getMessage());
        }

        foreach (['treatment_plans', 'patient_treatment_teeth', 'treatment_sessions'] as $table) {
            $this->assertTrue(Schema::hasTable($table), $table.' was dropped.');
        }
        $this->assertTrue(PatientTreatment::query()->whereKey($treatment->id)->exists());
    }

    private function migration(): object
    {
        return require database_path(self::MIGRATION);
    }

    private function createTreatment(): PatientTreatment
    {
        $tenant = Tenant::factory()->create();
        app(CurrentTenant::class)->set($tenant->id);
        Sanctum::actingAs(User::factory()->create(['tenant_id' => $tenant->id, 'role' => UserRole::OWNER]), ['*']);

        $templateId = $this->postJson('/api/v1/treatment-templates', [
            'name_ar' => 'حشو',
            'name_en' => 'Filling',
            'category' => 'medical',
            'scope' => 'tooth',
            'default_price' => 250,
            'estimated_duration_minutes' => 30,
        ])->assertCreated()->json('data.id');

        $id = $this->postJson('/api/v1/patient-treatments', [
            'patient_id' => Patient::factory()->create(['tenant_id' => $tenant->id])->id,
            'treatment_template_id' => $templateId,
            'tooth_numbers' => ['16'],
        ])->assertCreated()->json('data.id');

        return PatientTreatment::query()->findOrFail($id);
    }
}
