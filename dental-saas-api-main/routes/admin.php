<?php

use App\Http\Controllers\Admin\AuditLogController;
use App\Http\Controllers\Admin\Auth\LoginController;
use App\Http\Controllers\Admin\Auth\LogoutController;
use App\Http\Controllers\Admin\Auth\MeController;
use App\Http\Controllers\Admin\ClinicController;
use App\Http\Controllers\Admin\DashboardController;
use App\Http\Controllers\Admin\MembershipController;
use App\Http\Controllers\Admin\PlatformUserController;
use App\Http\Controllers\Admin\PrescriptionTemplateController;
use App\Http\Controllers\Admin\RoleController;
use App\Http\Controllers\Admin\SubscriptionController;
use App\Http\Controllers\Admin\TenantController;
use App\Http\Controllers\Admin\WhatsappController;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\Route;

Route::prefix('auth')->group(function () {
    Route::post('login', LoginController::class)->middleware('throttle:login');
});

Route::middleware(['auth:sanctum', 'is_admin', 'platform.context'])->group(function () {
    Route::post('auth/logout', LogoutController::class);
    Route::get('auth/me', MeController::class);

    Route::get('/ping', function (Request $request) {
        $admin = $request->user();

        return response()->json([
            'message' => 'Admin API works!',
            'admin' => [
                'id' => $admin->id,
                'name' => $admin->name,
                'email' => $admin->email,
            ],
        ]);
    });

    Route::get('dashboard', DashboardController::class);

    Route::get('whatsapp', [WhatsappController::class, 'overview']);
    Route::get('whatsapp/clinics', [WhatsappController::class, 'clinics']);
    Route::patch('whatsapp/settings', [WhatsappController::class, 'updateSettings'])->middleware('throttle:admin-mutations');
    Route::get('whatsapp/clinics/{tenant}', [WhatsappController::class, 'show'])->whereUuid('tenant');
    Route::patch('whatsapp/clinics/{tenant}', [WhatsappController::class, 'updateClinic'])->whereUuid('tenant')->middleware('throttle:admin-mutations');
    Route::post('whatsapp/clinics/{tenant}/session', [WhatsappController::class, 'createSession'])->whereUuid('tenant')->middleware('throttle:admin-mutations');
    Route::post('whatsapp/clinics/{tenant}/refresh', [WhatsappController::class, 'refresh'])->whereUuid('tenant')->middleware('throttle:admin-mutations');
    Route::get('whatsapp/clinics/{tenant}/qr', [WhatsappController::class, 'qr'])->whereUuid('tenant');
    Route::post('whatsapp/clinics/{tenant}/logout', [WhatsappController::class, 'logout'])->whereUuid('tenant')->middleware('throttle:admin-mutations');
    Route::get('whatsapp/clinics/{tenant}/messages', [WhatsappController::class, 'messages'])->whereUuid('tenant');

    Route::get('clinics', [ClinicController::class, 'index']);
    Route::get('clinics/usage', [ClinicController::class, 'usage']);
    Route::post('clinics', [ClinicController::class, 'store'])->middleware('throttle:admin-mutations');
    Route::get('clinics/{clinic}', [ClinicController::class, 'show'])->whereUuid('clinic');
    Route::get('clinics/{clinic}/export', [ClinicController::class, 'export'])->whereUuid('clinic')->middleware('throttle:admin-export');
    Route::post('clinics/{clinic}/members', [ClinicController::class, 'addMember'])->whereUuid('clinic')->middleware('throttle:admin-mutations');
    Route::patch('clinics/{clinic}', [ClinicController::class, 'update'])->whereUuid('clinic')->middleware('throttle:admin-mutations');
    Route::post('clinics/{clinic}/suspend', [ClinicController::class, 'suspend'])->whereUuid('clinic')->middleware('throttle:admin-mutations');
    Route::post('clinics/{clinic}/activate', [ClinicController::class, 'activate'])->whereUuid('clinic')->middleware('throttle:admin-mutations');
    Route::delete('clinics/{clinic}', [ClinicController::class, 'destroy'])->whereUuid('clinic')->middleware('throttle:admin-mutations');
    Route::get('clinics/{clinic}/members', [ClinicController::class, 'members'])->whereUuid('clinic');

    Route::get('users', [PlatformUserController::class, 'index']);
    Route::get('users/{platformUser}', [PlatformUserController::class, 'show'])->whereUuid('platformUser');
    Route::post('users/{platformUser}/activate', [PlatformUserController::class, 'activate'])->whereUuid('platformUser')->middleware('throttle:admin-mutations');
    Route::post('users/{platformUser}/deactivate', [PlatformUserController::class, 'deactivate'])->whereUuid('platformUser')->middleware('throttle:admin-mutations');
    Route::post('users/{platformUser}/revoke-sessions', [PlatformUserController::class, 'revokeSessions'])->whereUuid('platformUser')->middleware('throttle:admin-mutations');

    Route::get('memberships', [MembershipController::class, 'index']);
    Route::post('memberships', [MembershipController::class, 'store'])->middleware('throttle:admin-mutations');
    Route::patch('memberships/{membership}', [MembershipController::class, 'update'])->whereUuid('membership')->middleware('throttle:admin-mutations');
    Route::post('memberships/{membership}/revoke', [MembershipController::class, 'revoke'])->whereUuid('membership')->middleware('throttle:admin-mutations');
    Route::post('memberships/{membership}/restore', [MembershipController::class, 'restore'])->whereUuid('membership')->middleware('throttle:admin-mutations');

    Route::get('roles', [RoleController::class, 'index']);
    Route::get('roles/{role}', [RoleController::class, 'show'])->where('role', 'owner|doctor|receptionist');

    Route::get('audit-logs', [AuditLogController::class, 'index']);

    Route::middleware('throttle:admin-mutations')->group(function () {
        Route::put('tenants/{tenant}/prescription-template', [PrescriptionTemplateController::class, 'update'])->whereUuid('tenant');
        Route::apiResource('subscriptions', SubscriptionController::class)->only(['store', 'update']);
        Route::patch('subscriptions/{subscription}/mark-paid', [SubscriptionController::class, 'markAsPaid'])->whereUuid('subscription');
    });

    Route::apiResource('tenants', TenantController::class)->only(['index', 'show']);
    Route::get('tenants/{tenant}/prescription-template', [PrescriptionTemplateController::class, 'show'])->whereUuid('tenant');
    Route::apiResource('subscriptions', SubscriptionController::class)->only(['index']);
});
