import type { Metadata } from "next";
import { MissingSessionError, requireActor } from "@/shell/actor";
import { listContractRequests } from "./query";
import { ContractQueue } from "./queue";
import { visibleContractError } from "./status";

export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: "Contract queue",
};

export default async function ContractsPage({
  searchParams,
}: {
  searchParams?: Promise<{ error?: string | string[] }>;
}) {
  try {
    await requireActor();
  } catch (error) {
    if (error instanceof MissingSessionError) {
      return (
        <main>
          <section className="card">
            <h2>Contract queue</h2>
            <p>Sign in to read contract requests.</p>
            <p>
              <a href="/sign-in">Sign in</a>
            </p>
          </section>
        </main>
      );
    }
    throw error;
  }

  const params = searchParams ? await searchParams : undefined;
  const rows = await listContractRequests();
  return (
    <main>
      <ContractQueue error={visibleContractError(params?.error)} rows={rows} />
    </main>
  );
}
