import { MissingSessionError, requireActor } from "../../shell/actor";
import { LeaveBalanceList } from "./balance-list";
import { listLeaveBalances } from "./balances";

export const dynamic = "force-dynamic";

export async function LeaveBalancesScreen() {
  try {
    await requireActor();
  } catch (error) {
    if (!(error instanceof MissingSessionError)) {
      throw error;
    }
    return (
      <main>
        <section className="card" id="leave-balances">
          <h2>Leave balances</h2>
          <p>Sign in to read leave balances.</p>
          <p>
            <a href="/sign-in">Sign in</a>
          </p>
        </section>
      </main>
    );
  }

  const balances = await listLeaveBalances();
  return (
    <main>
      <LeaveBalanceList balances={balances} />
    </main>
  );
}
