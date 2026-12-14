import { existsSync, readFileSync, readdirSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { endPool, query, withTransaction } from "@/shell/db";
import { ExportError, exportAttendanceRegister } from "./export";

const START = "2099-03-01";
const END = "2099-03-02";

function assert(condition: unknown, message: string): asserts condition {
  if (!condition) {
    throw new Error(message);
  }
}

function loadEnvFile(): void {
  const envPath = fileURLToPath(new URL("../../../.env.local", import.meta.url));
  const text = readFileSync(envPath, "utf8");
  for (const line of text.split(/\r?\n/)) {
    if (!line || line.startsWith("#")) {
      continue;
    }
    const eq = line.indexOf("=");
    if (eq === -1) {
      continue;
    }
    const key = line.slice(0, eq);
    if (process.env[key] === undefined) {
      process.env[key] = line.slice(eq + 1);
    }
  }
}

function scanSources(): void {
  const folder = new URL(".", import.meta.url);
  for (const name of readdirSync(folder)) {
    if (name === "check.ts" || !/\.(ts|tsx)$/.test(name)) {
      continue;
    }
    const source = readFileSync(new URL(name, folder), "utf8");
    assert(!/\bdelete\s+from\b/i.test(source), `${name} deletes rows`);
    assert(!/\bupdate\s+attendance_/i.test(source), `${name} updates attendance`);
    assert(!/\binsert\s+into\s+attendance_/i.test(source), `${name} writes attendance`);
    assert(!source.includes("shell/nav"), `${name} reads nav.ts`);
  }

  const listRoute = fileURLToPath(new URL("../../app/audit/page.tsx", import.meta.url));
  assert(existsSync(listRoute), "the audit list page is missing");
  const listRouteSource = readFileSync(listRoute, "utf8");
  assert(listRouteSource.includes("@/features/audit/page"), "the audit list route does not render the list");
  const list = readFileSync(new URL("page.tsx", import.meta.url), "utf8");
  assert(list.includes("<h2>Audit</h2>"), "the audit screen title is not an h2");
  assert(!/<h1[\s>]/.test(list), "the audit list renders a second header");
  assert(!/<header[\s>]/.test(list), "the audit list renders a second header");
  for (const label of ["Actor", "Action", "Entity", "Detail", "Time"]) {
    assert(list.includes(`>${label}<`), `the audit list omits ${label}`);
  }

  const exportRoute = fileURLToPath(new URL("../../app/audit/export/page.tsx", import.meta.url));
  assert(existsSync(exportRoute), "the export page is missing");
  const exportRouteSource = readFileSync(exportRoute, "utf8");
  assert(
    exportRouteSource.includes("@/features/audit/export-page"),
    "the export page does not render the ranged export",
  );
  const exportPage = readFileSync(new URL("export-page.tsx", import.meta.url), "utf8");
  assert(exportPage.includes("<h2>Attendance export</h2>"), "the export screen title is not an h2");
  assert(exportPage.includes("<ExportForm"), "the export page does not render the ranged export");
  assert(!/<h1[\s>]/.test(exportPage), "the export page renders a second header");
  assert(!/<header[\s>]/.test(exportPage), "the export page renders a second header");
  const form = readFileSync(new URL("export-form.tsx", import.meta.url), "utf8");
  assert(form.includes('name="start"') && form.includes('name="end"'), "the ranged export fields changed");
}

type Totals = {
  records: number;
  breaks: number;
  corrections: number;
  exports: number;
};

async function totals(): Promise<Totals> {
  const result = await query<{
    records: number;
    breaks: number;
    corrections: number;
    exports: number;
  }>(
    `select
       (select count(*)::int from attendance_records) as records,
       (select count(*)::int from attendance_breaks) as breaks,
       (select count(*)::int from attendance_corrections) as corrections,
       (select count(*)::int from audit_log where action = 'export') as exports`,
  );
  const row = result.rows[0];
  assert(row, "totals query returned no row");
  return {
    records: Number(row.records),
    breaks: Number(row.breaks),
    corrections: Number(row.corrections),
    exports: Number(row.exports),
  };
}

function sameTotals(before: Totals, after: Totals): boolean {
  return (
    before.records === after.records &&
    before.breaks === after.breaks &&
    before.corrections === after.corrections &&
    before.exports === after.exports
  );
}

async function rolledBack(fn: () => Promise<void>): Promise<void> {
  let failure: unknown;
  try {
    await withTransaction(async () => {
      try {
        await fn();
      } catch (error) {
        failure = error;
      }
      throw new Error("rollback-check");
    });
  } catch (error) {
    if (error instanceof Error && error.message === "rollback-check") {
      if (failure) {
        throw failure;
      }
      return;
    }
    throw error;
  }
  throw new Error("export check committed a transaction");
}

async function run(): Promise<void> {
  const before = await totals();
  let reversed = false;
  try {
    await exportAttendanceRegister("hr@pixelette.tech", END, START);
  } catch (error) {
    reversed = error instanceof ExportError && error.message === "End date is before the start date";
  }
  assert(reversed, "an end date before the start date was accepted");
  assert(sameTotals(before, await totals()), "a rejected export wrote a row");

  await rolledBack(async () => {
    const file = await exportAttendanceRegister("hr@pixelette.tech", START, END);
    assert(file.csv.startsWith("\uFEFF"), "CSV has no Excel byte order mark");
    assert(file.csv.includes(START), "CSV omits the start date");
    assert(file.csv.includes(END), "CSV omits the end date");
    assert(file.filename === `attendance-${START}-through-${END}.csv`, "CSV filename changed");
    const inside = await totals();
    assert(inside.records === before.records, "export changed attendance records");
    assert(inside.breaks === before.breaks, "export changed attendance breaks");
    assert(inside.corrections === before.corrections, "export changed attendance corrections");
    assert(inside.exports === before.exports + 1, "export did not write one audit row");
    const row = await query<{ n: number }>(
      `select count(*)::int as n
       from audit_log
       where action = 'export'
         and actor = $1
         and entity_type = 'attendance'
         and entity_id = $2`,
      ["hr@pixelette.tech", `${START}/${END}`],
    );
    assert(Number(row.rows[0]?.n ?? 0) === 1, "the export audit row was not stored");
  });

  assert(sameTotals(before, await totals()), "the rolled-back export changed Neon");
}

async function main(): Promise<void> {
  scanSources();
  loadEnvFile();
  await run();
  console.log("export checks passed");
}

main()
  .catch((error: unknown) => {
    console.error(error instanceof Error ? error.message : error);
    process.exitCode = 1;
  })
  .finally(async () => {
    await endPool();
  });
