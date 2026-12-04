import { apiClient } from "@/lib/api";
import { CashflowData, DateRange, ExpenseBreakdownData, FinancialAnalyticsData, IncomeExpenseData, InvoiceStatusAnalyticsData, PatientsAnalyticsData, RefundBreakdownData } from "@/types";

export const dashboardApi = {
  getFinancialAnalytics: async (): Promise<FinancialAnalyticsData> => {
    return apiClient.get<FinancialAnalyticsData>(
      "/dashboard/financial-analytics"
    );
  },

  getIncomeExpense: async (range: DateRange): Promise<IncomeExpenseData> => {
    return apiClient.get<IncomeExpenseData>(
      "/dashboard/income-expense",
      { range }
    );
  },

  getPatients: async (range: DateRange): Promise<PatientsAnalyticsData> => {
    return apiClient.get<PatientsAnalyticsData>(
      "/dashboard/patients",
      { range }
    );
  },

  getCashflow: async (range: DateRange): Promise<CashflowData> => {
    return apiClient.get<CashflowData>(
      "/dashboard/cashflow",
      { range }
    );
  },

  getExpenseBreakdown: async (range: DateRange): Promise<ExpenseBreakdownData> => {
    return apiClient.get<ExpenseBreakdownData>(
      "/dashboard/expense-breakdown",
      { range }
    );
  },

  getInvoiceStatus: async (range: DateRange): Promise<InvoiceStatusAnalyticsData> => {
    return apiClient.get<InvoiceStatusAnalyticsData>(
      "/dashboard/invoice-status",
      { range }
    );
  },

  getRefundBreakdown: async (range: DateRange): Promise<RefundBreakdownData> => {
    return apiClient.get<RefundBreakdownData>(
      "/dashboard/refund-breakdown",
      { range }
    );
  },
};
