import type { ReactNode } from "react";
import type { Metadata } from "next";
import { MissingSessionError, requireActor } from "@/shell/actor";
import { ExportForm } from "./export-form";

export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: "Attendance export",
};

function ExportScreen({ children }: { children: ReactNode }) {
  return (
    <main>
      <h2>Attendance export</h2>
      <section className="card" id="attendance-export">
        {children}
      </section>
    </main>
  );
}

export default async function AttendanceExportPage() {
  try {
    await requireActor();
  } catch (error) {
    if (!(error instanceof MissingSessionError)) {
      throw error;
    }
    return (
      <ExportScreen>
        <p>Sign in to export attendance.</p>
      </ExportScreen>
    );
  }

  return (
    <ExportScreen>
      <p className="muted">CSV from a start date through an end date.</p>
      <ExportForm />
    </ExportScreen>
  );
}
