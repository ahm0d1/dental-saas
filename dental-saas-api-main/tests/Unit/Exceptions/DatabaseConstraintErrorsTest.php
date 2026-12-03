<?php

namespace Tests\Unit\Exceptions;

use App\Exceptions\DatabaseConstraintErrors;
use Illuminate\Database\QueryException;
use PDOException;
use Tests\TestCase;

class DatabaseConstraintErrorsTest extends TestCase
{
    public function test_unique_violation_points_at_the_duplicated_column(): void
    {
        $errors = DatabaseConstraintErrors::from($this->queryException(
            '23505',
            "ERROR:  duplicate key value violates unique constraint \"users_email_unique\"\nDETAIL:  Key (email)=(a@clinic.com) already exists."
        ));

        $this->assertSame(['email' => [__('errors.duplicate_value')]], $errors);
    }

    public function test_composite_unique_violation_uses_the_last_column(): void
    {
        $errors = DatabaseConstraintErrors::from($this->queryException(
            '23505',
            "ERROR:  duplicate key value violates unique constraint\nDETAIL:  Key (tenant_id, phone)=(abc, 0100) already exists."
        ));

        $this->assertSame(['phone'], array_keys($errors));
    }

    public function test_unique_violation_without_a_readable_key_falls_back_to_record(): void
    {
        $errors = DatabaseConstraintErrors::from($this->queryException('23505', 'duplicate key'));

        $this->assertSame(['record'], array_keys($errors));
    }

    public function test_exclusion_violation_reports_the_doctor_slot(): void
    {
        $errors = DatabaseConstraintErrors::from($this->queryException('23P01', 'conflicting key value'));

        $this->assertSame(['doctor_id' => [__('errors.doctor_slot_taken')]], $errors);
    }

    public function test_other_database_errors_are_not_mapped(): void
    {
        $this->assertNull(DatabaseConstraintErrors::from($this->queryException('42P01', 'relation does not exist')));
    }

    private function queryException(string $sqlState, string $detail): QueryException
    {
        $pdo = new PDOException($detail);
        $pdo->errorInfo = [$sqlState, 7, $detail];

        return new QueryException('pgsql', 'insert into users', [], $pdo);
    }
}
