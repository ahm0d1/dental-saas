<?php

namespace Tests\Feature\Treasury;

use App\Support\Tenancy\CurrentTenant;
use App\Treasury\BusinessDay;
use Illuminate\Database\QueryException;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Str;
use Tests\TestCase;

/**
 * The closing lock seen from a second session. The test's own connection runs inside
 * RefreshDatabase's transaction, so both sessions here are extra connections and the
 * clinic row is committed for real (and deleted at the end).
 */
class ClinicLockTest extends TestCase
{
    private string $default;

    private string $tenantId;

    protected function setUp(): void
    {
        parent::setUp();

        $this->default = DB::getDefaultConnection();
        $config = config('database.connections.'.$this->default);
        config([
            'database.connections.lock_closing' => $config,
            'database.connections.lock_other' => $config,
        ]);

        $this->tenantId = (string) Str::uuid();
        DB::connection('lock_other')->table('tenants')->insert([
            'id' => $this->tenantId,
            'name' => 'Lock test clinic',
            'subdomain' => 'lock-test-'.Str::lower(Str::random(8)),
            'locale' => 'ar',
            'status' => 'active',
            'created_at' => now(),
            'updated_at' => now(),
        ]);
    }

    protected function tearDown(): void
    {
        DB::setDefaultConnection($this->default);
        DB::connection('lock_closing')->rollBack(0);
        DB::connection('lock_other')->rollBack(0);
        DB::connection('lock_other')->table('tenants')->where('id', $this->tenantId)->delete();
        DB::purge('lock_closing');
        DB::purge('lock_other');

        parent::tearDown();
    }

    public function test_a_closing_blocks_money_writes_but_not_foreign_key_inserts(): void
    {
        $this->holdClosingLock();

        $other = DB::connection('lock_other');
        $other->beginTransaction();
        $other->statement("set local lock_timeout = '500ms'");

        // What Postgres takes for every insert whose foreign key points at this clinic.
        $other->select('select id from tenants where id = ? for key share', [$this->tenantId]);

        // What a payment, refund, expense or cash movement takes (BusinessDay::forNewRow).
        try {
            $other->select('select id from tenants where id = ? for share', [$this->tenantId]);
            $this->fail('A money write went through while the day was being closed.');
        } catch (QueryException $exception) {
            $this->assertSame('55P03', $exception->errorInfo[0] ?? null);
        }
    }

    public function test_two_closings_still_wait_for_each_other(): void
    {
        $this->holdClosingLock();

        $other = DB::connection('lock_other');
        $other->beginTransaction();
        $other->statement("set local lock_timeout = '500ms'");

        try {
            $other->select('select id from tenants where id = ? '.BusinessDay::EXCLUSIVE_LOCK, [$this->tenantId]);
            $this->fail('A second closing took the clinic lock.');
        } catch (QueryException $exception) {
            $this->assertSame('55P03', $exception->errorInfo[0] ?? null);
        }
    }

    /**
     * Runs the real lockClinic() on the lock_closing session and keeps its transaction open.
     */
    private function holdClosingLock(): void
    {
        DB::setDefaultConnection('lock_closing');
        DB::beginTransaction();
        app(CurrentTenant::class)->set($this->tenantId);
        app(BusinessDay::class)->lockClinic(exclusive: true);
        DB::setDefaultConnection($this->default);
    }
}
