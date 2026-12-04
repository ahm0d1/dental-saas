import { redirect } from "next/navigation";

/** Legacy route — appointments list lives on the calendar page. */
export default function AppointmentsPage() {
  redirect("/calendar");
}
