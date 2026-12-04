<?php

namespace Tests\Unit\Support;

use App\Support\ToothNumber;
use PHPUnit\Framework\TestCase;

class ToothNumberTest extends TestCase
{
    public function test_is_valid_accepts_permanent_and_primary_numbers_only(): void
    {
        foreach (['11', '18', '21', '28', '31', '38', '41', '48', '51', '55', '61', '65', '71', '75', '81', '85'] as $number) {
            $this->assertTrue(ToothNumber::isValid($number), $number);
        }

        foreach (['56', '86', '19', '49', '90', '09', '5', '545', '', '54a'] as $number) {
            $this->assertFalse(ToothNumber::isValid($number), $number);
        }
    }

    public function test_is_primary_is_true_only_for_valid_primary_numbers(): void
    {
        foreach (['51', '55', '61', '65', '71', '75', '81', '85'] as $number) {
            $this->assertTrue(ToothNumber::isPrimary($number), $number);
        }

        foreach (['11', '46', '48', '56', '86', '19', '5', ''] as $number) {
            $this->assertFalse(ToothNumber::isPrimary($number), $number);
        }
    }
}
