import { redirect } from "next/navigation";

export default function RefundsPage() {
  redirect("/reports?tab=refunds");
}
