import type { Metadata } from "next";
import { MissingSessionError, requireActor } from "@/shell/actor";
import { ExportForm } from "./export-form";

export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: "Attendance export",
};

export default async function AttendanceExportPage() {
  try {
    await requireActor();
  } catch (error) {
    if (!(error instanceof MissingSessionError)) {
      throw error;
    }
    return (
      <main>
        <section className="card" id="attendance-export">
          <h2>Attendance export</h2>
          <p>Sign in to export attendance.</p>
        </section>
      </main>
    );
  }

  return (
    <main>
      <section className="card" id="attendance-export">
        <h2>Attendance export</h2>
        <p className="muted">CSV from a start date through an end date.</p>
        <ExportForm />
      </section>
    </main>
  );
}
