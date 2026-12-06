<?php

use App\Enums\ClinicModule;
use App\Enums\UserRole;
use App\Http\Controllers\Api\PublicBookingController;
use App\Http\Controllers\Api\V1\AppointmentController;
use App\Http\Controllers\Api\V1\AuditLogController;
use App\Http\Controllers\Api\V1\Auth\ForgotPasswordController;
use App\Http\Controllers\Api\V1\Auth\LoginController;
use App\Http\Controllers\Api\V1\Auth\LogoutController;
use App\Http\Controllers\Api\V1\Auth\ProfileAvatarController;
use App\Http\Controllers\Api\V1\Auth\ProfileController;
use App\Http\Controllers\Api\V1\Auth\ResetPasswordController;
use App\Http\Controllers\Api\V1\BookingRequestController;
use App\Http\Controllers\Api\V1\CashHandoverController;
use App\Http\Controllers\Api\V1\CashMovementController;
use App\Http\Controllers\Api\V1\ClinicBookingSettingsController;
use App\Http\Controllers\Api\V1\ClinicBrandingController;
use App\Http\Controllers\Api\V1\ClinicRolePermissionController;
use App\Http\Controllers\Api\V1\ClinicWhatsappController;
use App\Http\Controllers\Api\V1\WhatsappInboxController;
use App\Http\Controllers\Api\V1\ClinicWorkingHoursController;
use App\Http\Controllers\Api\V1\DashboardController;
use App\Http\Controllers\Api\V1\ExpenseController;
use App\Http\Controllers\Api\V1\InventoryItemController;
use App\Http\Controllers\Api\V1\InventoryTransactionController;
use App\Http\Controllers\Api\V1\InvoiceController;
use App\Http\Controllers\Api\V1\InvoiceItemController;
use App\Http\Controllers\Api\V1\LabController;
use App\Http\Controllers\Api\V1\LabWorkController;
use App\Http\Controllers\Api\V1\LabWorkTypeController;
use App\Http\Controllers\Api\V1\MedicineController;
use App\Http\Controllers\Api\V1\PatientController;
use App\Http\Controllers\Api\V1\PatientImportController;
use App\Http\Controllers\Api\V1\PatientTreatmentController;
use App\Http\Controllers\Api\V1\PaymentController;
use App\Http\Controllers\Api\V1\PrescriptionController;
use App\Http\Controllers\Api\V1\RefundController;
use App\Http\Controllers\Api\V1\ToothNoteController;
use App\Http\Controllers\Api\V1\ToothRecordController;
use App\Http\Controllers\Api\V1\TreasuryController;
use App\Http\Controllers\Api\V1\TreatmentPlanController;
use App\Http\Controllers\Api\V1\TreatmentTemplateController;
use App\Http\Controllers\Api\V1\UserController;
use App\Http\Controllers\Api\V1\WaitlistBookingController;
use App\Http\Controllers\Api\V1\WaitlistEntryController;
use App\Http\Controllers\Api\V1\WaitlistMatchController;
use App\Http\Controllers\Api\V1\XrayAttachmentController;
use App\Http\Controllers\Api\WahaWebhookController;
use App\Http\Controllers\MediaController;
use App\Http\Middleware\EnsureClinicModule;
use App\Http\Middleware\EnsureUserRole;
use App\Models\CashMovement;
use App\Models\User;
use Illuminate\Support\Facades\Route;

// Private uploaded files (x-rays, prescriptions, letterheads) are stored on this
// server, not on S3. Only the short-lived signed URL built by App\Support\MediaStorage
// reaches them, so a bare path is not enough.
Route::get('media/{path}', MediaController::class)
    ->where('path', '.*')
    ->middleware('signed')
    ->name('media.show');

Route::prefix('v1')->group(function () {

    // Auth Routes (Public)
    Route::post('auth/login', LoginController::class)->middleware('throttle:login');
    Route::post('auth/forgot-password', ForgotPasswordController::class)->middleware('throttle:6,1');
    Route::post('auth/reset-password', ResetPasswordController::class)->middleware('throttle:6,1');

    // Protected Routes
    Route::middleware(['auth:sanctum', 'tenant'])->group(function () {

        // Audit Logs (Owner only)
        Route::get('audit-logs', [AuditLogController::class, 'index']);

        Route::get('clinic/working-hours', [ClinicWorkingHoursController::class, 'show']);

        // Profile & Auth
        Route::prefix('auth')->group(function () {
            Route::post('logout', LogoutController::class);
            Route::get('me', [ProfileController::class, 'show']);
            Route::match(['put', 'patch'], 'me', [ProfileController::class, 'update']);
            Route::post('me/avatar', [ProfileAvatarController::class, 'store']);
            Route::delete('me/avatar', [ProfileAvatarController::class, 'destroy']);
        });

        // Patients API Resource
        Route::get('patients/address-suggestions', [PatientController::class, 'addressSuggestions']);
        Route::get('patients/import/template', [PatientImportController::class, 'template']);
        Route::post('patients/import/preview', [PatientImportController::class, 'preview'])->middleware('throttle:patient-import');
        Route::post('patients/import/{job}/preview', [PatientImportController::class, 'reinterpret'])->whereUuid('job');
        Route::post('patients/import/{job}/confirm', [PatientImportController::class, 'confirm'])->whereUuid('job')->middleware('idempotent');
        Route::delete('patients/import/{job}', [PatientImportController::class, 'destroy'])->whereUuid('job');
        Route::get('patients/import/{job}/errors', [PatientImportController::class, 'errors'])->whereUuid('job');
        Route::apiResource('patients', PatientController::class);

        // Tooth Records
        Route::get('patients/{patient}/tooth-records', [ToothRecordController::class, 'index']);
        Route::post('patients/{patient}/tooth-records', [ToothRecordController::class, 'store']);
        Route::get('patients/{patient}/odontogram', [ToothRecordController::class, 'odontogram']);
        Route::get('patients/{patient}/tooth-notes', [ToothNoteController::class, 'index']);
        Route::post('patients/{patient}/tooth-notes', [ToothNoteController::class, 'store']);
        Route::delete('tooth-notes/{toothNote}', [ToothNoteController::class, 'destroy']);
        Route::get('patients/{patient}/treatments', [PatientTreatmentController::class, 'forPatient']);
        Route::get('patients/{patient}/next-treatment', [PatientTreatmentController::class, 'next']);
        Route::get('patients/{patient}/treatment-plans', [TreatmentPlanController::class, 'index'])->middleware('clinic.permission:patient:view');
        Route::get('patients/{patient}/xray-attachments', [XrayAttachmentController::class, 'index']);
        Route::post('patients/{patient}/xray-attachments', [XrayAttachmentController::class, 'store']);
        Route::delete('patients/{patient}/xray-attachments/{xray}', [XrayAttachmentController::class, 'destroy']);

        // Appointments API Resource + Custom Endpoint
        Route::get('appointments/unresolved', [AppointmentController::class, 'unresolved']);
        Route::get('appointments/same-day-notice', [AppointmentController::class, 'sameDayNotice']);
        Route::apiResource('appointments', AppointmentController::class);
        Route::patch('appointments/{appointment}/status', [AppointmentController::class, 'updateStatus']);
        Route::post('appointments/{appointment}/whatsapp/{message}/resend', [AppointmentController::class, 'resendWhatsapp'])
            ->middleware(EnsureClinicModule::using(ClinicModule::WHATSAPP));

        Route::middleware(EnsureClinicModule::using(ClinicModule::ONLINE_BOOKING))->group(function () {
            Route::get('booking-requests', [BookingRequestController::class, 'index']);
            Route::get('booking-alerts', [BookingRequestController::class, 'alerts']);
            Route::post('booking-alerts/read', [BookingRequestController::class, 'markAlertsRead']);
            Route::post('booking-requests/{appointment}/confirm', [BookingRequestController::class, 'confirm']);
            Route::post('booking-requests/{appointment}/cancel', [BookingRequestController::class, 'cancel']);
            Route::post('reschedule-requests/{rescheduleRequest}/approve', [BookingRequestController::class, 'approve']);
            Route::post('reschedule-requests/{rescheduleRequest}/reject', [BookingRequestController::class, 'reject']);
            Route::post('booking-requests/{appointment}/manage-token', [BookingRequestController::class, 'reissue']);
        });

        Route::middleware(EnsureClinicModule::using(ClinicModule::WAITLIST))->group(function () {
            Route::get('waitlist/matches', [WaitlistMatchController::class, 'matches'])->middleware('clinic.permission:waitlist:view');
            Route::get('waitlist', [WaitlistEntryController::class, 'index'])->middleware('clinic.permission:waitlist:view');
            Route::post('waitlist', [WaitlistEntryController::class, 'store'])->middleware('clinic.permission:waitlist:manage');
            Route::patch('waitlist/{entry}', [WaitlistEntryController::class, 'update'])->middleware('clinic.permission:waitlist:manage');
            Route::delete('waitlist/{entry}', [WaitlistEntryController::class, 'destroy'])->middleware('clinic.permission:waitlist:manage');
            Route::post('waitlist/{entry}/book', [WaitlistBookingController::class, 'book'])->middleware('clinic.permission:waitlist:manage');
        });

        // Read-only endpoints (owner, receptionist, doctor)
        Route::get('doctors/availability', [UserController::class, 'doctorAvailability'])
            ->middleware(EnsureUserRole::using(UserRole::OWNER, UserRole::DOCTOR, UserRole::RECEPTIONIST));
        Route::get('doctors', [UserController::class, 'doctors']);
        Route::apiResource('treatment-templates', TreatmentTemplateController::class)
            ->parameters(['treatment-templates' => 'treatmentTemplate'])
            ->only(['index', 'show'])
            ->middleware('clinic.permission:treatment:view');
        Route::apiResource('patient-treatments', PatientTreatmentController::class)
            ->parameters(['patient-treatments' => 'patientTreatment'])
            ->only(['index', 'show'])
            ->middleware('clinic.permission:patient:view');
        Route::get('patient-treatments/{patientTreatment}/invoice-summary', [PatientTreatmentController::class, 'invoiceSummary']);

        Route::middleware(EnsureUserRole::using(UserRole::OWNER, UserRole::DOCTOR))->group(function () {
            Route::patch('patient-treatments/{patientTreatment}/status', [PatientTreatmentController::class, 'updateStatus']);
            Route::post('patient-treatments/{patientTreatment}/retreat', [PatientTreatmentController::class, 'retreat']);
            Route::delete('patient-treatments/{patientTreatment}', [PatientTreatmentController::class, 'destroy']);
            Route::post('patient-treatments/{patientTreatment}/sessions', [PatientTreatmentController::class, 'storeSession']);
            Route::patch('treatment-sessions/{treatmentSession}', [PatientTreatmentController::class, 'updateSession']);
            Route::patch('patient-treatments/{patientTreatment}/teeth', [PatientTreatmentController::class, 'updateTeeth']);
        });

        Route::get('invoices', [InvoiceController::class, 'index'])->middleware('clinic.permission:invoice:view');
        Route::get('invoices/{invoice}', [InvoiceController::class, 'show'])->middleware('clinic.permission:invoice:view');
        Route::get('patients/{patient}/invoices-summary', [InvoiceController::class, 'patientSummary'])->middleware('clinic.permission:invoice:view');

        Route::get('invoices/{invoice}/items', [InvoiceItemController::class, 'index']);

        Route::get('invoices/{invoice}/payments', [PaymentController::class, 'index']);
        Route::get('invoices/{invoice}/payments/{payment}', [PaymentController::class, 'show']);

        // Inventory
        Route::middleware(EnsureClinicModule::using(ClinicModule::INVENTORY))->group(function () {
            Route::apiResource('inventory-items', InventoryItemController::class)->parameters(['inventory-items' => 'inventoryItem']);
            Route::get('inventory-items/{inventoryItem}/transactions', [InventoryTransactionController::class, 'index']);
            Route::post('inventory-items/{inventoryItem}/transactions', [InventoryTransactionController::class, 'store']);
            Route::patch('inventory-items/{inventoryItem}/restore', [InventoryItemController::class, 'restore']);
        });

        // External labs and cases sent to them
        Route::middleware(EnsureClinicModule::using(ClinicModule::LABS))->group(function () {
            Route::get('patients/{patient}/lab-works', [LabWorkController::class, 'forPatient']);
            Route::get('lab-works/summary', [LabWorkController::class, 'summary']);
            Route::apiResource('labs', LabController::class);
            Route::get('lab-work-types', [LabWorkTypeController::class, 'index']);
            Route::post('lab-work-types', [LabWorkTypeController::class, 'store']);
            Route::delete('lab-work-types/{labWorkType}', [LabWorkTypeController::class, 'destroy']);
            Route::patch('labs/{lab}/deactivate', [LabController::class, 'deactivate']);
            Route::patch('labs/{lab}/reactivate', [LabController::class, 'reactivate']);
            Route::apiResource('lab-works', LabWorkController::class)
                ->parameters(['lab-works' => 'labWork'])
                ->except(['destroy']);
            Route::patch('lab-works/{labWork}/status', [LabWorkController::class, 'updateStatus']);
        });

        // Prescriptions and the medicines library they pick from
        Route::middleware(EnsureClinicModule::using(ClinicModule::PRESCRIPTIONS))->group(function () {
            Route::get('medicines', [MedicineController::class, 'index']);
            Route::post('medicines', [MedicineController::class, 'store']);
            Route::put('medicines/{medicine}', [MedicineController::class, 'update']);
            Route::patch('medicines/{medicine}/deactivate', [MedicineController::class, 'deactivate']);
            Route::patch('medicines/{medicine}/restore', [MedicineController::class, 'restore']);

            Route::get('patients/{patient}/prescriptions', [PrescriptionController::class, 'index']);
            Route::post('patients/{patient}/prescriptions', [PrescriptionController::class, 'store']);
            Route::get('prescriptions/{prescription}', [PrescriptionController::class, 'show']);
            Route::put('prescriptions/{prescription}', [PrescriptionController::class, 'update']);
            Route::delete('prescriptions/{prescription}', [PrescriptionController::class, 'destroy']);
            Route::post('prescriptions/{prescription}/image', [PrescriptionController::class, 'storeImage']);
            Route::get('clinic/prescription-template', [PrescriptionController::class, 'template']);
        });

        // Dashboard Analytics
        Route::get('dashboard/overview', [DashboardController::class, 'overview']);
        Route::middleware('clinic.permission:dashboard:financials')->group(function () {
            Route::get('dashboard/financial-analytics', [DashboardController::class, 'financialAnalytics']);
            Route::get('dashboard/income-expense', [DashboardController::class, 'incomeExpense']);
            Route::get('dashboard/patients', [DashboardController::class, 'patients']);
            Route::get('dashboard/cashflow', [DashboardController::class, 'cashflow']);
            Route::get('dashboard/expense-breakdown', [DashboardController::class, 'expenseBreakdown']);
            Route::get('dashboard/invoice-status', [DashboardController::class, 'invoiceStatus']);
            Route::get('dashboard/refund-breakdown', [DashboardController::class, 'refundBreakdown']);
        });

        Route::get('expenses', [ExpenseController::class, 'index'])->middleware('clinic.permission:expense:view');
        Route::post('expenses', [ExpenseController::class, 'store'])->middleware(['clinic.permission:expense:create', 'idempotent']);

        // Treasury: access depends on the day (TreasuryAccess), checked in the controllers and CashMovementPolicy.
        // Payments, refunds and expenses never need it; the auto-close keeps running without it.
        Route::middleware(EnsureClinicModule::using(ClinicModule::TREASURY))->group(function () {
            Route::get('treasury/status', [TreasuryController::class, 'status']);
            Route::get('treasury/days', [TreasuryController::class, 'index']);
            Route::get('treasury/days/{date}', [TreasuryController::class, 'show'])->where('date', '\\d{4}-\\d{2}-\\d{2}');
            Route::post('treasury/days/{date}/close', [TreasuryController::class, 'close'])->where('date', '\\d{4}-\\d{2}-\\d{2}');
            Route::post('treasury/days/{date}/count', [TreasuryController::class, 'count'])->where('date', '\\d{4}-\\d{2}-\\d{2}');
            Route::delete('treasury/days/{date}/close', [TreasuryController::class, 'reopen'])->where('date', '\\d{4}-\\d{2}-\\d{2}');
            Route::post('treasury/days/{date}/review', [TreasuryController::class, 'review'])->where('date', '\\d{4}-\\d{2}-\\d{2}');
            Route::get('treasury/cash-movements', [CashMovementController::class, 'index']);
            Route::post('treasury/cash-movements', [CashMovementController::class, 'store'])->can('create', CashMovement::class)->middleware('idempotent');
            Route::delete('treasury/cash-movements/{cashMovement}', [CashMovementController::class, 'destroy'])->can('delete', 'cashMovement');
            Route::post('treasury/handovers', [CashHandoverController::class, 'store']);
            Route::post('treasury/handovers/{handover}/receive', [CashHandoverController::class, 'receive']);
            Route::post('treasury/handovers/{handover}/review', [CashHandoverController::class, 'review']);
        });

        // Treatments and invoices: owner, doctor, receptionist.
        Route::middleware(EnsureUserRole::using(UserRole::OWNER, UserRole::DOCTOR, UserRole::RECEPTIONIST))->group(function () {
            Route::post('treatment-templates', [TreatmentTemplateController::class, 'store'])->middleware('clinic.permission:treatment:create');
            Route::put('treatment-templates/{treatmentTemplate}', [TreatmentTemplateController::class, 'update'])->middleware('clinic.permission:treatment:edit');
            Route::patch('treatment-templates/{treatmentTemplate}/toggle-active', [TreatmentTemplateController::class, 'toggleActive'])->middleware('clinic.permission:treatment:toggleActive');
            Route::post('patients/{patient}/treatment-plans', [TreatmentPlanController::class, 'store']);
            Route::put('treatment-plans/{treatmentPlan}', [TreatmentPlanController::class, 'update']);
            Route::post('patient-treatments', [PatientTreatmentController::class, 'store']);
            Route::post('patients/{patient}/treatments', [PatientTreatmentController::class, 'storeForPatient']);
            Route::put('patient-treatments/{patientTreatment}', [PatientTreatmentController::class, 'update']);

            Route::post('invoices/{invoice}/delete-planned-treatments', [InvoiceController::class, 'deletePlannedTreatments']);
            Route::post('invoices/{invoice}/items', [InvoiceItemController::class, 'store']);
            Route::put('invoices/{invoice}/items/{item}', [InvoiceItemController::class, 'update']);
            Route::delete('invoices/{invoice}/items/{item}', [InvoiceItemController::class, 'destroy']);
            Route::post('invoice-items/{item}/void', [InvoiceItemController::class, 'voidItem']);
            Route::post('invoice-items/{item}/reprice-done', [InvoiceItemController::class, 'repriceDone']);

            Route::post('invoices/{invoice}/payments', [PaymentController::class, 'store'])->middleware(['clinic.permission:payment:create', 'idempotent']);
        });

        Route::middleware('clinic.permission:invoice:refund')->group(function () {
            Route::get('refunds', [RefundController::class, 'index']);
            Route::get('refunds/{refund}', [RefundController::class, 'show']);
            Route::post('invoices/{invoice}/refunds', [RefundController::class, 'store'])->middleware('idempotent');
        });

        Route::middleware('clinic.permission:clinic:branding')->group(function () {
            Route::post('clinic/logo', [ClinicBrandingController::class, 'updateLogo']);
            Route::patch('clinic/branding', [ClinicBrandingController::class, 'updateBranding']);
            Route::patch('clinic/theme', [ClinicBrandingController::class, 'updateTheme']);
        });

        // UserPolicy decides. It checks the clinic permission and who the target is.
        Route::get('staff', [UserController::class, 'index'])->can('viewAny', User::class);
        Route::post('staff', [UserController::class, 'store'])->can('create', User::class);
        Route::put('staff/{user}', [UserController::class, 'update'])->can('update', 'user');
        Route::patch('staff/{user}/toggle-active', [UserController::class, 'toggleActive'])->can('toggleActive', 'user');
        Route::delete('treatment-templates/{treatmentTemplate}', [TreatmentTemplateController::class, 'destroy'])->middleware('clinic.permission:treatment:delete');
        Route::delete('invoices/{invoice}', [InvoiceController::class, 'destroy'])->middleware('clinic.permission:invoice:delete');
        Route::put('invoices/{invoice}/payments/{payment}', [PaymentController::class, 'update'])->middleware('clinic.permission:payment:edit');
        Route::delete('invoices/{invoice}/payments/{payment}', [PaymentController::class, 'destroy'])->middleware('clinic.permission:payment:delete');

        Route::middleware(EnsureUserRole::using(UserRole::OWNER))->group(function () {
            Route::get('role-permissions', [ClinicRolePermissionController::class, 'index']);
            Route::put('role-permissions/{role}', [ClinicRolePermissionController::class, 'update']);
            Route::put('clinic/working-hours', [ClinicWorkingHoursController::class, 'update']);
            Route::put('treatment-templates/{treatmentTemplate}/booking-default', [TreatmentTemplateController::class, 'setBookingDefault']);
            Route::delete('treatment-templates/{treatmentTemplate}/booking-default', [TreatmentTemplateController::class, 'clearBookingDefault']);
            Route::middleware(EnsureClinicModule::using(ClinicModule::WHATSAPP))->group(function () {
                Route::get('clinic/whatsapp', [ClinicWhatsappController::class, 'show']);
                Route::post('clinic/whatsapp/connect', [ClinicWhatsappController::class, 'connect'])->middleware('throttle:10,1');
                Route::post('clinic/whatsapp/refresh', [ClinicWhatsappController::class, 'refresh'])->middleware('throttle:20,1');
                Route::get('clinic/whatsapp/qr', [ClinicWhatsappController::class, 'qr'])->middleware('throttle:20,1');
                Route::post('clinic/whatsapp/logout', [ClinicWhatsappController::class, 'logout'])->middleware('throttle:10,1');

                // WhatsApp inbox (chat list, thread, replies, labels, tags).
                Route::get('clinic/whatsapp/inbox', [WhatsappInboxController::class, 'index']);
                Route::get('clinic/whatsapp/inbox/meta', [WhatsappInboxController::class, 'meta']);
                Route::post('clinic/whatsapp/inbox/subscribe', [WhatsappInboxController::class, 'subscribe'])->middleware('throttle:6,1');
                Route::post('clinic/whatsapp/inbox/tags', [WhatsappInboxController::class, 'storeTag']);
                Route::delete('clinic/whatsapp/inbox/tags/{tag}', [WhatsappInboxController::class, 'destroyTag'])->whereUuid('tag');
                Route::post('clinic/whatsapp/inbox/quick-replies', [WhatsappInboxController::class, 'storeQuickReply']);
                Route::delete('clinic/whatsapp/inbox/quick-replies/{quickReply}', [WhatsappInboxController::class, 'destroyQuickReply'])->whereUuid('quickReply');
                Route::get('clinic/whatsapp/inbox/{conversation}/messages', [WhatsappInboxController::class, 'messages'])->whereUuid('conversation');
                Route::post('clinic/whatsapp/inbox/{conversation}/messages', [WhatsappInboxController::class, 'send'])->whereUuid('conversation')->middleware('throttle:60,1');
                Route::post('clinic/whatsapp/inbox/{conversation}/read', [WhatsappInboxController::class, 'markRead'])->whereUuid('conversation');
                Route::patch('clinic/whatsapp/inbox/{conversation}', [WhatsappInboxController::class, 'update'])->whereUuid('conversation');
            });
            Route::middleware(EnsureClinicModule::using(ClinicModule::ONLINE_BOOKING))->group(function () {
                Route::get('clinic/booking-settings', [ClinicBookingSettingsController::class, 'show']);
                Route::put('clinic/booking-settings', [ClinicBookingSettingsController::class, 'update']);
            });
            Route::delete('treatment-plans/{treatmentPlan}', [TreatmentPlanController::class, 'destroy']);
            Route::delete('expenses/{expense}', [ExpenseController::class, 'destroy']);
        });
    });

    // WAHA sends every status change and delivery receipt from one IP.
    Route::post('webhooks/waha', WahaWebhookController::class)->middleware('throttle:600,1');
});

Route::prefix('public')->group(function () {
    Route::get('clinics/{slug}', [PublicBookingController::class, 'show'])->middleware('throttle:portal-availability');
    Route::get('clinics/{slug}/availability', [PublicBookingController::class, 'availability'])->middleware('throttle:portal-availability');
    Route::post('clinics/{slug}/holds', [PublicBookingController::class, 'storeHold'])->middleware('throttle:portal-holds');
    Route::delete('clinics/{slug}/holds/{token}', [PublicBookingController::class, 'destroyHold'])->middleware('throttle:portal-holds');
    Route::post('clinics/{slug}/bookings', [PublicBookingController::class, 'storeBooking'])->middleware('throttle:portal-submit');
    Route::get('manage/{token}', [PublicBookingController::class, 'manage'])->middleware('throttle:portal-manage');
    Route::post('manage/{token}/cancel', [PublicBookingController::class, 'manageCancel'])->middleware('throttle:portal-manage');
    Route::get('manage/{token}/availability', [PublicBookingController::class, 'manageAvailability'])->middleware('throttle:portal-manage');
    Route::post('manage/{token}/reschedule', [PublicBookingController::class, 'manageReschedule'])->middleware('throttle:portal-manage');
});
