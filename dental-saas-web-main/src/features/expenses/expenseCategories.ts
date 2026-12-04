import { ExpenseCategory } from "@/types";

export const EXPENSE_CATEGORY_OPTIONS: { value: ExpenseCategory; icon: string }[] = [
  { value: "electricity", icon: "⚡" },
  { value: "internet", icon: "🌐" },
  { value: "rent", icon: "🏢" },
  { value: "water", icon: "💧" },
  { value: "salary", icon: "💼" },
  { value: "lab", icon: "🧪" },
  { value: "other", icon: "📋" },
];
