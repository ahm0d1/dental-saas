<?php

namespace App\Services;

use App\Enums\TreatmentCategory;
use App\Enums\TreatmentScope;
use App\Models\TreatmentTemplate;
use App\Support\TreatmentTemplateName;
use Illuminate\Database\Eloquent\Collection;

class DefaultTreatmentTemplatesProvisioner
{
    /**
     * @return array<string, TreatmentTemplate>
     */
    public function provision(): array
    {
        $existing = TreatmentTemplate::query()->get();
        $templates = [];

        foreach ($this->definitions() as $key => $definition) {
            $match = $this->matching($existing, $definition);
            if ($match === null) {
                $match = TreatmentTemplate::query()->create(array_merge($definition, ['is_active' => true]));
                $existing->push($match);
            }
            $templates[$key] = $match;
        }

        return $templates;
    }

    /**
     * Default rows this clinic does not already have.
     * A row counts as present when its normalized Arabic or English name matches the default.
     *
     * @return list<array{name_ar: string, name_en: string}>
     */
    public function missing(): array
    {
        $existing = TreatmentTemplate::query()->get();
        $missing = [];

        foreach ($this->definitions() as $definition) {
            if ($this->matching($existing, $definition) !== null) {
                continue;
            }

            $missing[] = [
                'name_ar' => $definition['name_ar'],
                'name_en' => $definition['name_en'],
            ];
        }

        return $missing;
    }

    /**
     * @param  Collection<int, TreatmentTemplate>  $existing
     * @param  array{name_ar: string, name_en: string, category: TreatmentCategory, scope: TreatmentScope, description: string, default_price: int, estimated_duration_minutes: int}  $definition
     */
    private function matching(Collection $existing, array $definition): ?TreatmentTemplate
    {
        $normalizedAr = TreatmentTemplateName::normalize($definition['name_ar']);
        $normalizedEn = TreatmentTemplateName::normalize($definition['name_en']);

        $match = $existing->first(function (TreatmentTemplate $template) use ($normalizedAr, $normalizedEn): bool {
            $arabic = TreatmentTemplateName::normalize($template->name_ar);
            $english = TreatmentTemplateName::normalize($template->name_en);

            return ($normalizedAr !== '' && $arabic === $normalizedAr)
                || ($normalizedEn !== '' && $english === $normalizedEn);
        });

        return $match instanceof TreatmentTemplate ? $match : null;
    }

    /**
     * @return array<string, array{name_ar: string, name_en: string, category: TreatmentCategory, scope: TreatmentScope, description: string, default_price: int, estimated_duration_minutes: int}>
     */
    private function definitions(): array
    {
        return [
            'exam' => [
                'name_ar' => 'فحص',
                'name_en' => 'Exam',
                'category' => TreatmentCategory::VISIT,
                'scope' => TreatmentScope::FULL_MOUTH,
                'description' => 'Routine dental examination.',
                'default_price' => 0,
                'estimated_duration_minutes' => 30,
            ],
            'consultation' => [
                'name_ar' => 'استشارة',
                'name_en' => 'Consultation',
                'category' => TreatmentCategory::VISIT,
                'scope' => TreatmentScope::FULL_MOUTH,
                'description' => 'Initial or specialist consultation.',
                'default_price' => 0,
                'estimated_duration_minutes' => 30,
            ],
            'follow_up' => [
                'name_ar' => 'متابعة',
                'name_en' => 'Follow-up',
                'category' => TreatmentCategory::VISIT,
                'scope' => TreatmentScope::FULL_MOUTH,
                'description' => 'Follow-up visit.',
                'default_price' => 0,
                'estimated_duration_minutes' => 15,
            ],
            'filling' => [
                'name_ar' => 'حشوة',
                'name_en' => 'Filling',
                'category' => TreatmentCategory::MEDICAL,
                'scope' => TreatmentScope::TOOTH,
                'description' => 'Direct restoration for a single tooth.',
                'default_price' => 0,
                'estimated_duration_minutes' => 45,
            ],
            'root_canal' => [
                'name_ar' => 'علاج عصب',
                'name_en' => 'Root canal',
                'category' => TreatmentCategory::MEDICAL,
                'scope' => TreatmentScope::TOOTH,
                'description' => 'Endodontic treatment per tooth.',
                'default_price' => 0,
                'estimated_duration_minutes' => 90,
            ],
            'crown' => [
                'name_ar' => 'تاج',
                'name_en' => 'Crown',
                'category' => TreatmentCategory::MEDICAL,
                'scope' => TreatmentScope::TOOTH,
                'description' => 'Single-tooth crown.',
                'default_price' => 0,
                'estimated_duration_minutes' => 60,
            ],
            'extraction' => [
                'name_ar' => 'خلع',
                'name_en' => 'Extraction',
                'category' => TreatmentCategory::SURGICAL,
                'scope' => TreatmentScope::TOOTH,
                'description' => 'Tooth extraction.',
                'default_price' => 0,
                'estimated_duration_minutes' => 30,
            ],
            'cleaning' => [
                'name_ar' => 'تنظيف',
                'name_en' => 'Cleaning',
                'category' => TreatmentCategory::PREVENTIVE,
                'scope' => TreatmentScope::FULL_MOUTH,
                'description' => 'Prophylaxis and polishing.',
                'default_price' => 0,
                'estimated_duration_minutes' => 45,
            ],
        ];
    }
}
