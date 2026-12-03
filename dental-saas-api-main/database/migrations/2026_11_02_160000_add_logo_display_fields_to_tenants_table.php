<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        Schema::table('tenants', function (Blueprint $table) {
            $table->decimal('logo_aspect_ratio', 6, 3)->nullable()->after('logo_path');
            $table->boolean('logo_needs_light_bg')->default(false)->after('logo_aspect_ratio');
        });

        $rows = DB::table('tenants')->whereNotNull('logo_path')->get(['id', 'logo_path']);

        foreach ($rows as $row) {
            $updates = ['logo_needs_light_bg' => true];
            $absolute = public_path((string) $row->logo_path);

            if (is_file($absolute)) {
                $size = @getimagesize($absolute);
                if ($size !== false && $size[1] > 0) {
                    $updates['logo_aspect_ratio'] = round($size[0] / $size[1], 3);
                }
            }

            DB::table('tenants')->where('id', $row->id)->update($updates);
        }
    }

    public function down(): void
    {
        Schema::table('tenants', function (Blueprint $table) {
            $table->dropColumn(['logo_aspect_ratio', 'logo_needs_light_bg']);
        });
    }
};
