import { ClinicThemeId } from "./clinicTheme";
import {
    AppointmentStatus,
    Gender,
    InventoryTransactionType,
    InvoiceRefundState,
    InvoiceStatus,
    RefundReasonCode,
    RefundType,
    PaymentMethod,
    TenantStatus,
    ToothCondition,
    ToothTreatmentStatus,
    UserRole,
} from "./enums";

export interface Tenant {
    id: string;
    name: string;
    subdomain: string;
    locale: "en" | "ar";
    logo_url?: string | null;
    logo_aspect_ratio: number | null;
    logo_needs_light_bg: boolean;
    theme?: ClinicThemeId | null;
    /** Modules the platform admin turned off for this clinic (see lib/clinicModules). */
    disabled_modules?: string[];
    status: TenantStatus;
    created_at: string;
    updated_at: string;
}

export interface User {
    id: string;
    name: string;
    email: string;
    phone?: string | null;
    avatar_url?: string | null;
    role: UserRole;
    permissions?: Record<string, boolean>;
    locale: "en" | "ar";
    working_days?: string[] | null;
    is_active: boolean;
    tenant?: Tenant;
    created_at: string;
    updated_at: string;
}

export interface AuthSession {
    access_token: string;
    user: User;
}

export interface Patient {
    id: string;
    full_name: string;
    phone: string;
    phone_warning?: string | null;
    date_of_birth?: string | null;
    /** Set when a row was imported as an age in years and had no date of birth. */
    age_years?: number | null;
    /** Completed years from the date of birth, or age_years when there is no date. */
    age?: number | null;
    gender?: Gender | null;
    address?: string | null;
    medical_history?: Record<string, unknown> | null;
    notes?: string | null;
    /** True when staff recorded that the patient asked to stop WhatsApp messages. */
    whatsapp_opt_out?: boolean;
    created_at: string;
    updated_at: string;
}

export interface Doctor {
    id: string;
    name: string;
    /** Present on GET /doctors?day= responses */
    works_on_day?: boolean;
}

export type DoctorAvailabilityState = "free" | "busy";

export interface DoctorAvailability {
    id: string;
    name: string;
    state: DoctorAvailabilityState;
    waiting_count: number;
    in_visit: boolean;
    next_booking_at: string | null;
    works_today: boolean | null;
}

export interface Appointment {
    id: string;
    patient_id: string;
    doctor_id: string;
    scheduled_at: string;
    checked_in_at?: string | null;
    started_at?: string | null;
    completed_at?: string | null;
    booked_doctor_id?: string | null;
    duration_minutes: number;
    status: AppointmentStatus;
    appointment_type?: "consultation" | "treatment_visit" | "follow_up" | "emergency";
    service_id?: string | null;
    fee?: number | string | null;
    notes?: string | null;
    source?: "staff" | "portal" | null;
    whatsapp?: Array<{
        id: string;
        type: string;
        status: string;
        skip_reason: string | null;
    }>;
    created_by: string;
    created_at: string;
    updated_at?: string | null;
    patient?: {
        id: string;
        name: string;
    };
    doctor?: {
        id: string;
        name: string;
    };
    treatment_sessions?: TreatmentSession[];
    service?: Pick<TreatmentTemplate, "id" | "name_ar" | "name_en" | "category"> | null;
    /** Present on GET /appointments/{id}. Null until check-in opens a visit invoice. */
    visit_billing?: AppointmentVisitBilling | null;
}

export interface AppointmentVisitBilling {
    invoice_id: string;
    total_amount: number;
    remaining_amount: number;
    paid_amount: number;
    status: InvoiceStatus;
}

export interface ToothRecord {
    id: string;
    patient_id: string;
    appointment_id: string;
    tooth_number: number;
    condition: ToothCondition;
    treatment_status: ToothTreatmentStatus;
    notes?: string | null;
    recorded_by: string;
    created_at: string;
}

export interface ToothNote {
    id: string;
    patient_treatment_tooth_id: string;
    tooth_number: string;
    body: string;
    created_by: { id: string; name: string } | null;
    created_at: string;
    can_delete: boolean;
}

export type TreatmentCategory =
  | "medical"
  | "preventive"
  | "cosmetic"
  | "orthodontic"
  | "surgical"
  | "other"
  | "visit";

export type TreatmentToothStatus = "planned" | "in_progress" | "done" | "skipped";

export type OdontogramToothState = "none" | "planned" | "in_progress" | "done";

export interface OdontogramToothTreatment {
  /** Patient treatment id */
  id: string;
  tooth_row_id: string;
  service_name_ar: string | null;
  service_name_en: string | null;
  status: TreatmentToothStatus;
  price: string;
  completed_at?: string | null;
  updated_at?: string | null;
  dentist_name?: string | null;
  invoice_id?: string | null;
  invoice_status?: string | null;
}

export interface OdontogramToothData {
  state: OdontogramToothState;
  treatments: OdontogramToothTreatment[];
}
export type TreatmentScope = "tooth" | "quadrant" | "arch" | "full_mouth";
export type PatientTreatmentStatus = "planned" | "in_progress" | "on_hold" | "completed" | "cancelled" | "failed";
export type FinancialStatus = "unpaid" | "partial" | "paid";
export type ConsentStatus = "not_required" | "pending" | "obtained" | "declined";
export type TreatmentType = "original" | "retreatment";
export type TreatmentSessionStatus = "scheduled" | "completed" | "in_progress" | "cancelled" | "no_show";
export type TreatmentPlanStatus = "draft" | "active" | "completed" | "cancelled";
export type TreatmentPriority = "high" | "medium" | "low" | "routine";
export type DerivedToothTreatmentStatus = "failed" | "in_progress" | "planned" | "completed" | "default";

export interface PatientTreatmentTooth {
    id?: string;
    tooth_number: string;
    status: TreatmentToothStatus;
    price: number;
    completed_at?: string | null;
}

export interface TreatmentTemplate {
    id: string;
    name_ar: string;
    name_en?: string | null;
    category: TreatmentCategory;
    scope: TreatmentScope;
    description?: string | null;
    default_price: number;
    estimated_duration_minutes: number;
    is_active: boolean;
    /** The clinic's default visit service, pre-selected when booking a new appointment. */
    is_booking_default?: boolean;
    created_at?: string | null;
    updated_at?: string | null;
}

export interface TreatmentPlan {
    id: string;
    patient_id: string;
    title: string;
    status: TreatmentPlanStatus;
    treatments?: PatientTreatment[];
    created_at?: string | null;
    updated_at?: string | null;
}

export interface TreatmentSession {
    id: string;
    patient_treatment_id: string;
    treatment?: PatientTreatment | null;
    appointment_id?: string | null;
    dentist_id?: string | null;
    session_date: string;
    status: TreatmentSessionStatus;
    notes?: string | null;
    dentist?: {
        id: string;
        name: string;
    } | null;
    appointment?: Appointment | null;
    tooth_numbers?: string[];
    created_at?: string | null;
    updated_at?: string | null;
}

export interface PatientTreatment {
    id: string;
    patient_id: string;
    treatment_plan_id?: string | null;
    treatment_template_id?: string | null;
    scope?: TreatmentScope;
    scope_detail?: string | null;
    agreed_price: number;
    total_price?: number;
    clinical_status: PatientTreatmentStatus;
    status?: PatientTreatmentStatus;
    cancellation_reason?: string | null;
    financial_status: FinancialStatus;
    consent_status: ConsentStatus;
    consent_document_ref?: string | null;
    parent_treatment_id?: string | null;
    treatment_type: TreatmentType;
    dentist_id?: string | null;
    doctor_id?: string | null;
    diagnosis?: string | null;
    priority: TreatmentPriority;
    notes?: string | null;
    started_at?: string | null;
    completed_at?: string | null;
    cancelled_at?: string | null;
    created_by?: string | null;
    tooth_numbers?: string[];
    teeth?: PatientTreatmentTooth[];
    patient?: Pick<Patient, "id" | "full_name" | "phone"> | null;
    plan?: Pick<TreatmentPlan, "id" | "title" | "status"> | null;
    template?: TreatmentTemplate | null;
    dentist?: {
        id: string;
        name: string;
    } | null;
    doctor?: {
        id: string;
        name: string;
    } | null;
    parent_treatment?: {
        id: string;
        clinical_status: PatientTreatmentStatus;
    } | null;
    sessions?: TreatmentSession[];
    invoice_id?: string | null;
    invoice_status?: string | null;
    created_at?: string | null;
    updated_at?: string | null;
}

export interface InvoiceItem {
    id: string;
    invoice_id: string;
    patient_treatment_id?: string | null;
    appointment_id?: string | null;
    description?: string | null;
    price: number;
    quantity: number;
    subtotal: number;
    refunded_amount?: number;
    patient_treatment?: PatientTreatment | null;
    created_at?: string | null;
}

export interface Payment {
    id: string;
    invoice_id: string;
    amount: number;
    deduct_amount?: number;
    deduct_reason?: string | null;
    paid_at?: string | null;
    method: PaymentMethod;
    received_by: string;
    receiver?: {
        id: string;
        name: string;
    } | null;
    notes?: string | null;
    created_at?: string | null;
}

export interface Refund {
    id: string;
    invoice_id: string;
    amount: number;
    type?: RefundType;
    reason_code: RefundReasonCode;
    reason_note?: string | null;
    method: PaymentMethod;
    refunded_by: string;
    refunded_at: string;
    refunded_by_user?: {
        id: string;
        name: string;
    } | null;
    invoice_item_id?: string | null;
    refunded_payment_id?: string | null;
    invoice_item?: {
        id: string;
        description?: string | null;
        subtotal?: number;
    } | null;
    invoice?: {
        id: string;
        status: InvoiceStatus;
        total_amount: number;
        patient_id: string;
        patient_name?: string | null;
        treatment_name?: string | null;
    } | null;
    created_at?: string | null;
}

export interface RefundListSummary {
    total_amount: number;
    total_count: number;
    performers: Array<{ id: string; name: string }>;
}

export interface Invoice {
    id: string;
    tenant_id: string;
    patient_id: string;
    appointment_id?: string | null;
    created_by: string;
    total_amount: number;
    remaining_amount: number;
    paid_amount?: number;
    net_paid?: number;
    net_paid_amount?: number;
    deducted_amount?: number;
    refunded_amount?: number;
    refund_state?: InvoiceRefundState;
    refund_due?: number;
    has_refund_due?: boolean;
    status: InvoiceStatus;
    patient?: {
        id: string;
        full_name: string;
        phone: string;
    };
    appointment?: {
        id: string;
        scheduled_at: string;
        status: AppointmentStatus;
    };
    creator?: {
        id: string;
        name: string;
    };
    items?: InvoiceItem[];
    payments?: Payment[];
    refunds?: Refund[];
    created_at?: string | null;
    updated_at?: string | null;
}

export interface InvoiceListItem {
    id: string;
    patient_id: string;
    patient_name?: string | null;
    total_amount: number;
    remaining_amount: number;
    status: InvoiceStatus;
    created_at?: string | null;
}

export interface PatientInvoicesSummary {
    patient_id: string;
    total_invoiced?: number;
    total_billed?: number;
    total_paid: number;
    total_collected?: number;
    total_refunded?: number;
    total_remaining: number;
    total_invoices?: number;
    total_invoices_count?: number;
}

export type InventoryListStatus = "active" | "inactive" | "all";

export interface InventoryItem {
    id: string;
    name: string;
    unit: string;
    cost_price: number;
    expiry_date?: string | null;
    supplier?: string | null;
    current_quantity: number;
    minimum_threshold?: number | null;
    is_low_stock: boolean;
    is_expired: boolean;
    is_expiring_soon: boolean;
    days_to_expiry: number | null;
    is_active: boolean;
    created_at?: string | null;
}

export interface Medicine {
    id: string;
    name: string;
    default_dose: string | null;
    default_frequency: string | null;
    default_duration: string | null;
    default_instructions: string | null;
    is_active: boolean;
    created_at?: string | null;
    updated_at?: string | null;
}

export interface PrescriptionItem {
    id?: string;
    medicine_id: string | null;
    name: string;
    dose: string | null;
    frequency: string | null;
    duration: string | null;
    instructions: string | null;
    sort_order: number;
}

export interface Prescription {
    id: string;
    patient_id: string;
    doctor_id: string;
    doctor_name: string;
    appointment_id: string | null;
    notes: string | null;
    items: PrescriptionItem[];
    /** Short-lived URL of the captured sheet. Null until an image is uploaded. */
    temporary_url?: string | null;
    created_at?: string | null;
    updated_at?: string | null;
}

export interface InventoryTransaction {
    id: string;
    inventory_item?: InventoryItem;
    type: InventoryTransactionType;
    quantity: number;
    reason?: string | null;
    performed_by?: {
        id: string;
        name: string;
    } | null;
    created_at?: string | null;
}

export interface AuditLog {
    id: string;
    action: "created" | "updated" | "deleted" | "restored";
    auditable_type: string;
    auditable_id: string;
    old_values?: Record<string, unknown> | null;
    new_values?: Record<string, unknown> | null;
    user?: {
        id: string;
        name: string;
    } | null;
    created_at: string;
}
export type ExpenseCategory = "electricity" | "internet" | "rent" | "water" | "salary" | "lab" | "other";

export interface Expense {
    id: string;
    tenant_id: string;
    category: ExpenseCategory;
    title: string;
    amount: number;
    expense_date: string;
    business_date: string;
    method?: PaymentMethod | null;
    created_by?: string | null;
    creator?: {
        id: string;
        name: string;
    } | null;
    notes?: string | null;
    created_at?: string | null;
}

export interface FinancialAnalyticsData {
    current_month: string;
    period: {
        from: string;
        to: string;
    };
    kpis: {
        total_invoiced_mtd: number;
        total_collected_mtd: number;
        total_refunded_mtd: number;
        refunds_count_mtd: number;
        net_collected_mtd: number;
        total_expenses_mtd: number;
        net_profit_mtd: number;
        collection_rate_mtd: number;
        outstanding_performed_all_time: number;
        overdue_amount_all_time: number;
    };
    refunds_by_reason_mtd?: Record<string, number>;
    invoices_summary_mtd: {
        total_invoices: number;
        paid_invoices: number;
        partially_paid_invoices: number;
        unpaid_invoices: number;
        refunded_invoices?: number;
    };
    expenses_breakdown_mtd: {
        electricity: number;
        internet: number;
        rent: number;
        water: number;
        salary: number;
        lab: number;
        /** Legacy API field from component stock-out; ignored in charts. */
        components?: number;
        other: number;
    };
    charts: {
        categories: string[];
        series: {
            name: string;
            data: number[];
        }[];
    };
}

export type DateRange = 'this_month' | 'last_month' | 'last_3_months' | 'last_6_months' | 'last_12_months';

export interface IncomeExpenseData {
    total_income: number;
    gross_income?: number;
    total_refunded?: number;
    refunds_count?: number;
    income_change_pct: number;
    total_expenses: number;
    expense_change_pct: number;
    series: { period: string; income: number; expenses: number; refunds?: number }[];
}

export interface PatientsAnalyticsData {
    scheduled: number;
    completed: number;
    no_show: number;
    cancelled: number;
}

export interface CashflowData {
    total: number;
    change_pct: number;
    points: { date: string; amount: number }[];
}

export interface ExpenseBreakdownData {
    electricity: number;
    internet: number;
    rent: number;
    water: number;
    salary: number;
    lab: number;
    /** Legacy API field from component stock-out; ignored in charts. */
    components?: number;
    other: number;
    total: number;
}

export type LabWorkStatus = "at_lab" | "received" | "cancelled";

export type LabWorkTimingKind = "overdue" | "due_today" | "due_in" | "on_time" | "late";

export interface Lab {
    id: string;
    name: string;
    phone: string;
    contact_person: string | null;
    address: string | null;
    default_turnaround_days: number | null;
    notes: string | null;
    is_active: boolean;
    created_at?: string;
    updated_at?: string;
}

export interface LabWorkTiming {
    kind: LabWorkTimingKind | null;
    days: number | null;
}

export interface LabWork {
    id: string;
    patient_id: string;
    lab_id: string;
    patient?: { id: string; full_name: string } | null;
    lab?: { id: string; name: string; is_active: boolean } | null;
    description: string;
    notes: string | null;
    sent_on: string;
    expected_on: string;
    received_on: string | null;
    status: LabWorkStatus;
    timing: LabWorkTiming;
    created_at?: string;
    updated_at?: string;
}

export interface LabWorkType {
    id: string;
    name: string;
    created_at?: string;
}

export interface LabWorkSummary {
    at_lab: number;
    overdue: number;
    due_this_week: number;
}

export interface InvoiceStatusAnalyticsData {
    paid: number;
    partial: number;
    unpaid: number;
    refunded?: number;
    total: number;
}

export interface RefundBreakdownData {
    total_amount: number;
    total_count: number;
    by_reason: Record<string, number>;
}

