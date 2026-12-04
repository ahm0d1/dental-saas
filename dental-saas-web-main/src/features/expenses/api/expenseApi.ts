import { apiClient } from "@/lib/api";
import { Expense, ExpenseCategory, PaymentMethod } from "@/types";

export interface GetExpensesParams extends Record<string, string | number | boolean | null | undefined> {
  category?: ExpenseCategory;
  date_from?: string;
  date_to?: string;
  page?: number;
  per_page?: number;
}

export interface CreateExpensePayload {
  category: ExpenseCategory;
  title?: string;
  amount: number;
  method?: PaymentMethod;
  notes?: string;
}

export const expenseApi = {
  getExpenses: async (params?: GetExpensesParams) => {
    return apiClient.getPaginated<Expense>("/expenses", params);
  },

  createExpense: async (payload: CreateExpensePayload, idempotencyKey?: string) => {
    return apiClient.post<Expense>(
      "/expenses",
      payload,
      idempotencyKey ? { headers: { "Idempotency-Key": idempotencyKey } } : undefined,
    );
  },

  deleteExpense: async (id: string) => {
    await apiClient.delete(`/expenses/${id}`);
  },
};
