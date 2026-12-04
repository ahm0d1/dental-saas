import { redirect } from "next/navigation";

export default function ClinicHoursPage() {
  redirect("/staff?tab=hours");
}
