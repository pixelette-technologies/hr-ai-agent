import { LeaveRequestsScreen } from "@/features/leave";

export default function LeavePage({
  searchParams,
}: {
  searchParams?: Promise<{
    view?: string;
    request?: string;
    file?: string;
    person?: string;
  }>;
}) {
  return <LeaveRequestsScreen searchParams={searchParams} />;
}
