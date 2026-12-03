<?php

namespace Tests\Feature\Admin;

use App\Enums\TreatmentCategory;
use App\Enums\TreatmentScope;
use App\Models\Tenant;
use App\Models\TreatmentTemplate;
use App\Support\Tenancy\CurrentTenant;
use Illuminate\Support\Facades\Artisan;
use Illuminate\Support\Facades\DB;
use Tests\TestCase;

class ProvisionClinicDefaultsCommandTest extends TestCase
{
    public function test_it_adds_only_missing_rows_and_leaves_a_renamed_or_edited_default_unchanged(): void
    {
        $clinic = Tenant::factory()->create(['subdomain' => 'north']);
        $currentTenant = app(CurrentTenant::class);
        $currentTenant->set($clinic->id);

        TreatmentTemplate::query()->create([
            'name_ar' => 'فحص',
            'name_en' => '  EXAM ',
            'category' => TreatmentCategory::VISIT,
            'scope' => TreatmentScope::FULL_MOUTH,
            'description' => 'Edited exam',
            'default_price' => 250,
            'estimated_duration_minutes' => 20,
            'is_active' => false,
        ]);
        TreatmentTemplate::query()->create([
            'name_ar' => '  تنظيف ',
            'name_en' => 'Scale and polish',
            'category' => TreatmentCategory::PREVENTIVE,
            'scope' => TreatmentScope::FULL_MOUTH,
            'description' => 'Clinic cleaning',
            'default_price' => 80,
            'estimated_duration_minutes' => 25,
            'is_active' => true,
        ]);
        $currentTenant->clear();

        $this->artisan('clinic:provision-defaults', ['tenant' => $clinic->subdomain])
            ->expectsOutputToContain('north ('.$clinic->id.')')
            ->expectsOutputToContain('added: Filling (حشوة)')
            ->assertSuccessful();

        $output = Artisan::output();
        $this->assertStringNotContainsString('added: Exam', $output);
        $this->assertStringNotContainsString('added: Cleaning', $output);

        $rows = DB::table('treatment_templates')->where('tenant_id', $clinic->id)->get();
        $this->assertCount(8, $rows);

        $exam = $rows->firstWhere('name_ar', 'فحص');
        $this->assertNotNull($exam);
        $this->assertSame('  EXAM ', $exam->name_en);
        $this->assertSame('Edited exam', $exam->description);
        $this->assertSame('250.00', $exam->default_price);
        $this->assertSame(20, $exam->estimated_duration_minutes);
        $this->assertFalse((bool) $exam->is_active);

        $cleaning = $rows->firstWhere('name_en', 'Scale and polish');
        $this->assertNotNull($cleaning);
        $this->assertSame('  تنظيف ', $cleaning->name_ar);
        $this->assertSame('Clinic cleaning', $cleaning->description);
        $this->assertSame('80.00', $cleaning->default_price);
        $this->assertSame(1, $rows->where('name_ar', '  تنظيف ')->count());
        $this->assertSame(0, $rows->where('name_en', 'Cleaning')->count());

        $filling = $rows->firstWhere('name_en', 'Filling');
        $this->assertNotNull($filling);
        $this->assertSame('0.00', $filling->default_price);

        $this->artisan('clinic:provision-defaults', ['tenant' => $clinic->subdomain])
            ->expectsOutputToContain('nothing to add')
            ->assertSuccessful();

        $this->assertSame(8, DB::table('treatment_templates')->where('tenant_id', $clinic->id)->count());
        $this->assertSame('250.00', DB::table('treatment_templates')->where('tenant_id', $clinic->id)->where('name_ar', 'فحص')->value('default_price'));
    }

    public function test_dry_run_writes_nothing(): void
    {
        $clinic = Tenant::factory()->create(['subdomain' => 'dry-clinic']);

        $this->artisan('clinic:provision-defaults', [
            'tenant' => $clinic->id,
            '--dry-run' => true,
        ])->expectsOutputToContain('would add: Exam (فحص)')
            ->expectsOutputToContain('would add: Cleaning (تنظيف)')
            ->assertSuccessful();

        $this->assertSame(0, DB::table('treatment_templates')->where('tenant_id', $clinic->id)->count());
        $this->assertStringNotContainsString('added:', Artisan::output());
    }

    public function test_it_refuses_to_run_without_a_clinic_or_all(): void
    {
        $clinic = Tenant::factory()->create(['subdomain' => 'untouched']);

        $this->artisan('clinic:provision-defaults')->assertFailed();
        $this->artisan('clinic:provision-defaults', [
            'tenant' => $clinic->subdomain,
            '--all' => true,
        ])->assertFailed();
        $this->artisan('clinic:provision-defaults', ['tenant' => 'missing-clinic'])->assertFailed();

        $this->assertSame(0, DB::table('treatment_templates')->where('tenant_id', $clinic->id)->count());
    }

    public function test_all_adds_missing_defaults_for_each_clinic(): void
    {
        $alpha = Tenant::factory()->create(['subdomain' => 'alpha']);
        $beta = Tenant::factory()->create(['subdomain' => 'beta']);

        $this->artisan('clinic:provision-defaults', ['--all' => true])
            ->expectsOutputToContain('alpha ('.$alpha->id.')')
            ->expectsOutputToContain('beta ('.$beta->id.')')
            ->expectsOutputToContain('added: Exam (فحص)')
            ->assertSuccessful();

        $this->assertSame(8, DB::table('treatment_templates')->where('tenant_id', $alpha->id)->count());
        $this->assertSame(8, DB::table('treatment_templates')->where('tenant_id', $beta->id)->count());
    }
}
