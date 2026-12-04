import { apiClient } from "@/lib/api";
import { Appointment, InventoryItem, InvoiceListItem } from "@/types";

export type DashboardOverviewData = {
  todayAppointments: Appointment[];
  totalPatients: number;
  invoices: InvoiceListItem[];
  totalInvoicedAllTime: number | null;
  outstandingBalanceAllTime: number | null;
  lowStockItems: InventoryItem[];
  expiryAlertItems: InventoryItem[];
};

export type FetchDashboardOverviewParams = {
  doctorId?: string;
  isDoctor: boolean;
  canViewDashboardFinancials: boolean;
  canViewInventoryAlerts: boolean;
};

type DashboardOverviewPayload = {
  today_appointments?: Appointment[];
  total_patients?: number;
  invoices?: InvoiceListItem[];
  total_invoiced_all_time?: number | null;
  outstanding_balance_all_time?: number | null;
  low_stock_items?: InventoryItem[];
  expiry_alert_items?: InventoryItem[];
};

function startEndOfTodayIso(): { startOfToday: string; endOfToday: string } {
  const now = new Date();
  const startOfToday = new Date(now.getFullYear(), now.getMonth(), now.getDate(), 0, 0, 0).toISOString();
  const endOfToday = new Date(now.getFullYear(), now.getMonth(), now.getDate(), 23, 59, 59).toISOString();
  return { startOfToday, endOfToday };
}

export async function fetchDashboardOverview(
  _params: FetchDashboardOverviewParams,
): Promise<DashboardOverviewData> {
  const { startOfToday, endOfToday } = startEndOfTodayIso();
  const data = await apiClient.get<DashboardOverviewPayload>("/dashboard/overview", {
    date_from: startOfToday,
    date_to: endOfToday,
  });

  return {
    todayAppointments: data.today_appointments ?? [],
    totalPatients: data.total_patients ?? 0,
    invoices: data.invoices ?? [],
    totalInvoicedAllTime: data.total_invoiced_all_time ?? null,
    outstandingBalanceAllTime: data.outstanding_balance_all_time ?? null,
    lowStockItems: data.low_stock_items ?? [],
    expiryAlertItems: data.expiry_alert_items ?? [],
  };
}
