import { redirect } from "next/navigation";

/**
 * Payments are managed directly per invoice (Phase 11 guardrail).
 * Redirect to invoices page to prevent 404.
 */
export default function PaymentsPage() {
  redirect("/invoices");
}
