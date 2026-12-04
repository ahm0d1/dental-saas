<?php

namespace Tests\Unit\Support;

use App\Support\PersonName;
use PHPUnit\Framework\Attributes\DataProvider;
use PHPUnit\Framework\TestCase;

class PersonNameTest extends TestCase
{
    /**
     * @return array<string, array{string, string}>
     */
    public static function sameNames(): array
    {
        return [
            'hamza on alef' => ['أحمد علي', 'احمد علي'],
            'hamza under alef' => ['إسراء', 'اسراء'],
            'madda' => ['آية', 'ايه'],
            'taa marbuta' => ['فاطمة', 'فاطمه'],
            'alef maqsura' => ['مصطفى', 'مصطفي'],
            'hamza on waw and yaa' => ['مؤمن هانئ', 'مومن هاني'],
            'tashkeel and tatweel' => ['مُحَمَّد', 'محـــمد'],
            'spaces and case' => ["  Omar \t Adel ", 'omar adel'],
        ];
    }

    #[DataProvider('sameNames')]
    public function test_spellings_staff_mix_up_compare_equal(string $first, string $second): void
    {
        $this->assertSame(PersonName::normalize($first), PersonName::normalize($second));
    }

    public function test_different_people_stay_different(): void
    {
        $this->assertNotSame(PersonName::normalize('محمد أحمد'), PersonName::normalize('فاطمة أحمد'));
        $this->assertNotSame(PersonName::normalize('Omar Adel'), PersonName::normalize('Mona Adel'));
    }
}
