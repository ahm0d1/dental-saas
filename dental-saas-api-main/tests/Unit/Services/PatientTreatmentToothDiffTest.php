<?php

namespace Tests\Unit\Services;

use App\Models\PatientTreatmentTooth;
use App\Services\InvoiceService;
use App\Services\PatientTreatmentService;
use ReflectionMethod;
use Tests\TestCase;

class PatientTreatmentToothDiffTest extends TestCase
{
    public function test_diff_keeps_matches_adds_new_numbers_and_removes_the_rest(): void
    {
        $first = $this->tooth('16');
        $second = $this->tooth('26');
        $third = $this->tooth('36');

        $diff = $this->diff([$first, $second, $third], ['36', '16', '46']);

        $this->assertSame([$first, $third], $diff['toKeep']);
        $this->assertSame(['46'], $diff['toAdd']);
        $this->assertSame([$second], $diff['toRemove']);
    }

    public function test_diff_reports_no_add_or_remove_for_the_same_set(): void
    {
        $first = $this->tooth('16');
        $second = $this->tooth('26');

        $diff = $this->diff([$first, $second], ['26', '16']);

        $this->assertSame([$first, $second], $diff['toKeep']);
        $this->assertSame([], $diff['toAdd']);
        $this->assertSame([], $diff['toRemove']);
    }

    /**
     * @param  list<PatientTreatmentTooth>  $existing
     * @param  list<string>  $requested
     * @return array{toKeep: list<PatientTreatmentTooth>, toAdd: list<string>, toRemove: list<PatientTreatmentTooth>}
     */
    private function diff(array $existing, array $requested): array
    {
        $service = new PatientTreatmentService($this->createMock(InvoiceService::class));
        $method = new ReflectionMethod(PatientTreatmentService::class, 'diffTeeth');

        /** @var array{toKeep: list<PatientTreatmentTooth>, toAdd: list<string>, toRemove: list<PatientTreatmentTooth>} $diff */
        $diff = $method->invoke($service, $existing, $requested);

        return $diff;
    }

    private function tooth(string $number): PatientTreatmentTooth
    {
        $tooth = new PatientTreatmentTooth;
        $tooth->tooth_number = $number;

        return $tooth;
    }
}
