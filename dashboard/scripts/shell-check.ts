import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { actorFromSession, canChangeDirectory, canCorrectAttendance, canEditLeaveBalances, MissingSessionError } from "../src/shell/actor";
import { insertAudit } from "../src/shell/audit";
import { endPool, query, withTransaction } from "../src/shell/db";
import { readWorkingEmployees } from "../src/shell/employees";
import { ensureSignerPasswords } from "../src/auth/signers";
import { nav } from "../src/shell/nav";

function assert(condition: unknown, message: string): asserts condition {
  if (!condition) {
    throw new Error(message);
  }
}

async function countAudit(): Promise<number> {
  const result = await query<{ n: number }>("select count(*)::int as n from audit_log");
  return Number(result.rows[0]?.n ?? 0);
}

function loadEnvFile(): void {
  const envPath = fileURLToPath(new URL("../.env.local", import.meta.url));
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

async function main(): Promise<void> {
  loadEnvFile();
  await ensureSignerPasswords();

  const employees = await readWorkingEmployees();
  assert(employees.length === 2, "expected two working employees");
  assert(
    employees.some((person) => person.fullName === "Ammar Hanif"),
    "Ammar Hanif was not returned",
  );
  assert(
    employees.some((person) => person.fullName === "Syed Bilal Rashid"),
    "Syed Bilal Rashid was not returned",
  );

  const named = await query<{ role: string }>(
    `select role
     from employees
     where full_name in ('Ammar Hanif', 'Syed Bilal Rashid')`,
  );
  assert(named.rows.length === 2, "Ammar or Bilal is missing");
  assert(
    named.rows.every((row) => row.role === "EMPLOYEE"),
    "an employee role was changed",
  );
  const signers = await query<{ n: number }>(
    `select count(*)::int as n
     from employees
     where lower(work_email) in ('hr@pixelette.tech', 'admin@pixelette.tech')`,
  );
  assert(Number(signers.rows[0]?.n ?? 0) === 0, "a signer was inserted as an employee");
  const slack = await query<{ slack_user_id: string | null }>(
    "select slack_user_id from employees",
  );
  assert(
    slack.rows.every((row) => row.slack_user_id !== "U0BE15JE5L5"),
    "the connector slack id is stored on an employee",
  );

  const workEmails = await query<{ work_email: string | null }>(
    "select work_email from employees",
  );
  for (const row of workEmails.rows) {
    if (!row.work_email) {
      continue;
    }
    let allowed = false;
    try {
      actorFromSession(row.work_email);
      allowed = true;
    } catch (error) {
      assert(error instanceof MissingSessionError, "employee email used the wrong error");
    }
    assert(!allowed, "an employee email was accepted as a signer");
  }

  let wrote = false;
  try {
    const actor = actorFromSession(null);
    wrote = true;
    await insertAudit(actor.id, "write", "shell", "gate", "should not write");
  } catch (error) {
    assert(!wrote, "a missing session wrote an audit row");
    assert(error instanceof MissingSessionError, "missing session was not rejected");
  }

  const hr = actorFromSession("hr@pixelette.tech");
  assert(hr.id === "hr@pixelette.tech", "hr actor id");
  assert(hr.role === "HR", "hr role");
  assert(canChangeDirectory(hr), "hr directory");
  assert(canCorrectAttendance(hr), "hr attendance");
  assert(canEditLeaveBalances(hr), "hr leave");

  const admin = actorFromSession("admin@pixelette.tech");
  assert(admin.role === "ADMIN", "admin role");
  assert(canChangeDirectory(admin), "admin directory");
  assert(canCorrectAttendance(admin), "admin attendance");
  assert(canEditLeaveBalances(admin), "admin leave");

  let outsider = false;
  try {
    actorFromSession("someone@example.com");
    outsider = true;
  } catch (error) {
    assert(error instanceof MissingSessionError, "unknown email used the wrong error");
  }
  assert(!outsider, "an unknown email became an actor");

  const mounted = [
    ["/directory", "Directory"],
    ["/attendance", "Attendance"],
    ["/leave", "Leave requests"],
    ["/leave#file-leave", "File leave"],
    ["/leave#leave-moves", "Leave moves"],
    ["/leave/balances", "Leave balances"],
    ["/contracts", "Contract queue"],
    ["/audit", "Audit log"],
    ["/audit/export", "Attendance export"],
  ] as const;
  assert(nav.length === mounted.length, "nav is missing a Phase 1 link");
  for (const [href, label] of mounted) {
    assert(
      nav.some((item) => item.href === href && item.label === label),
      `nav is missing ${label}`,
    );
  }
  const navSource = readFileSync(new URL("../src/shell/nav.ts", import.meta.url), "utf8");
  for (const feature of ["directory", "attendance", "leave", "contracts", "audit"]) {
    assert(navSource.includes(`@/features/${feature}`), `nav.ts does not import ${feature}`);
  }

  const beforeRollback = await countAudit();
  let rolledBack = false;
  try {
    await withTransaction(async () => {
      await insertAudit(hr.id, "write", "shell", "rollback", "should roll back");
      throw new Error("fail the transaction");
    });
  } catch (error) {
    rolledBack = error instanceof Error && error.message === "fail the transaction";
  }
  assert(rolledBack, "transaction did not roll back");
  assert((await countAudit()) === beforeRollback, "rolled back audit row was kept");

  let blocked = false;
  try {
    await query("delete from employees where id = 0");
  } catch (error) {
    blocked = error instanceof Error && error.message.includes("cannot delete");
  }
  assert(blocked, "delete was not rejected");

  const before = await countAudit();
  await insertAudit(hr.id, "write", "shell", "s6", "shell ready");
  const after = await countAudit();
  assert(after === before + 1, "insertAudit did not append a row");

  const saved = await query<{ actor: string; action: string; detail: string }>(
    `select actor, action, detail
     from audit_log
     where entity_type = 'shell' and entity_id = 's6'
     order by id desc
     limit 1`,
  );
  assert(saved.rows[0]?.actor === hr.id, "audit actor");
  assert(saved.rows[0]?.action === "write", "audit action");
  assert(saved.rows[0]?.detail === "shell ready", "audit detail");

  let rejectedDetail = false;
  try {
    await insertAudit(hr.id, "write", "shell", "s6", "salary note");
  } catch {
    rejectedDetail = true;
  }
  assert(rejectedDetail, "salary detail was stored");

  const still = await readWorkingEmployees();
  assert(still.length === 2, "a signer insert created an employee");
  console.log("shell checks passed");
}

main()
  .catch((error: unknown) => {
    console.error(error instanceof Error ? error.message : error);
    process.exitCode = 1;
  })
  .finally(async () => {
    await endPool();
  });
