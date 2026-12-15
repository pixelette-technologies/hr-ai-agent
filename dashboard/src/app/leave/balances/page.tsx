import { redirect } from "next/navigation";

export default function LeaveBalancesPage(): never {
  redirect("/leave?view=balances");
}
