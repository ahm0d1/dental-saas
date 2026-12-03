<?php

namespace Tests\Feature\Database;

use Illuminate\Support\Facades\DB;
use Tests\TestCase;

class ForeignKeyIndexTest extends TestCase
{
    public function test_every_foreign_key_column_leads_an_index(): void
    {
        $missing = DB::select(<<<'SQL'
            SELECT c.conrelid::regclass::text AS table_name,
                   string_agg(a.attname, ',' ORDER BY x.n) AS columns
            FROM pg_catalog.pg_constraint c
            CROSS JOIN LATERAL unnest(c.conkey) WITH ORDINALITY AS x(attnum, n)
            JOIN pg_catalog.pg_attribute a
              ON a.attnum = x.attnum AND a.attrelid = c.conrelid
            WHERE c.contype = 'f'
              AND NOT EXISTS (
                  SELECT 1 FROM pg_catalog.pg_index i
                  WHERE i.indrelid = c.conrelid
                    AND i.indisvalid
                    AND i.indisready
                    AND i.indpred IS NULL
                    AND (i.indkey::smallint[])[0:cardinality(c.conkey) - 1] = c.conkey
              )
            GROUP BY c.conrelid, c.conname
            ORDER BY table_name, columns
        SQL);

        $labels = array_map(
            static fn (object $row): string => $row->table_name.'.'.$row->columns,
            $missing,
        );

        $this->assertSame([], $labels, 'Foreign keys without a leading index: '.implode(', ', $labels));
    }
}
