import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { actorFromSession, MissingSessionError } from "@/shell/actor";
import { endPool, query, withTransaction } from "@/shell/db";
import { contractsNav } from "./index";
import type { ContractRequest } from "./query";
import { listContractRequests } from "./query";
import { ContractQueue } from "./queue";
import {
  CONTRACT_MISSING_ERROR,
  CONTRACT_STATUS_ERROR,
  ContractStatusError,
  setContractStatus,
  visibleContractError,
} from "./status";

const OPEN_SUBJECT = "Lane C open no link";
const NAMED_SUBJECT = "Lane C open with employee";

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

function htmlSection(html: string, sectionId: string, nextSectionId?: string): string {
  const start = html.indexOf(`id="${sectionId}"`);
  assert(start >= 0, `missing ${sectionId}`);
  if (!nextSectionId) {
    return html.slice(start);
  }
  const end = html.indexOf(`id="${nextSectionId}"`, start + sectionId.length);
  assert(end > start, `missing ${nextSectionId}`);
  return html.slice(start, end);
}

function article(html: string, subject: string): string {
  const needle = `>${subject}<`;
  const at = html.indexOf(needle);
  assert(at >= 0, `${subject} is not visible`);
  const start = html.lastIndexOf("<article", at);
  const end = html.indexOf("</article>", at);
  assert(start >= 0 && end > start, `${subject} is not in a card`);
  return html.slice(start, end);
}

function renderQueue(rows: ContractRequest[], error: string | null = null): string {
  return renderToStaticMarkup(createElement(ContractQueue, { rows, error }));
}

function assertOpenRowVisible(html: string, subject: string): void {
  const open = htmlSection(html, "open-contracts", "other-contracts");
  const card = article(open, subject);
  assert(card.includes(">Open<"), `${subject} is not marked open`);
  assert(card.includes("Save status"), `${subject} has no status control`);
  assert(card.includes('value="voided"'), `${subject} is missing a status`);
  assert(card.includes("<dd>open</dd>"), `${subject} status is not open`);
  assert(card.includes("No Drive link"), `${subject} is missing the empty Drive link`);
  assert(card.includes("Not closed"), `${subject} should show a null closed time`);
  assert(!htmlSection(html, "other-contracts").includes(`>${subject}<`), `${subject} left the open section`);
}

async function countContracts(subject: string): Promise<number> {
  const result = await query<{ n: number }>(
    "select count(*)::int as n from contract_requests where subject = $1",
    [subject],
  );
  return Number(result.rows[0]?.n ?? 0);
}

async function countAudit(): Promise<number> {
  const result = await query<{ n: number }>("select count(*)::int as n from audit_log");
  return Number(result.rows[0]?.n ?? 0);
}

function assertLaneFiles(): void {
  const files = ["query.ts", "status.ts", "actions.ts", "queue.tsx", "page.tsx", "index.ts", "http-check.ts"];
  for (const file of files) {
    const text = readFileSync(new URL(`./${file}`, import.meta.url), "utf8")
      .toLowerCase()
      .replaceAll("../../../.env.local", "");
    assert(!text.includes("docusign"), `${file} mentions DocuSign`);
    assert(!text.includes("envelope"), `${file} mentions an envelope`);
    assert(!text.includes("features/directory"), `${file} imports directory`);
    assert(!text.includes("features/attendance"), `${file} imports attendance`);
    assert(!text.includes("features/leave"), `${file} imports leave`);
    assert(!text.includes("features/audit"), `${file} imports audit`);
    assert(!text.includes("shell/nav"), `${file} imports nav`);
    assert(!text.includes("../"), `${file} leaves the lane by relative path`);
  }
}

async function main(): Promise<void> {
  loadEnvFile();
  assertLaneFiles();
  assert(contractsNav.href === "/contracts", "contracts href");
  assert(contractsNav.label === "Contract queue", "contracts label");
  assert(visibleContractError(CONTRACT_STATUS_ERROR) === CONTRACT_STATUS_ERROR, "known error");
  assert(visibleContractError("<script>") === null, "unknown error was shown");
  assert(visibleContractError(undefined) === null, "missing error");

  const blank = renderQueue([
    {
      id: "9",
      employeeId: null,
      employeeName: null,
      subject: OPEN_SUBJECT,
      status: "open",
      driveLink: "   ",
      closedAt: null,
    },
    {
      id: "8",
      employeeId: null,
      employeeName: null,
      subject: "Lane C unsafe link",
      status: "open",
      driveLink: "javascript:alert(1)",
      closedAt: null,
    },
  ]);
  assertOpenRowVisible(blank, OPEN_SUBJECT);
  const unsafe = article(htmlSection(blank, "open-contracts", "other-contracts"), "Lane C unsafe link");
  assert(!unsafe.includes('href="javascript:'), "unsafe Drive link became a link");
  assert(unsafe.includes("javascript:alert(1)"), "unsafe Drive link text was dropped");

  const closedView = renderQueue([
    {
      id: "7",
      employeeId: "1",
      employeeName: "Example Person",
      subject: "Lane C completed",
      status: "completed",
      driveLink: "https://drive.google.com/file/d/lane-c-check",
      closedAt: "2026-12-09T12:00:00.000Z",
    },
  ]);
  const completed = article(htmlSection(closedView, "other-contracts"), "Lane C completed");
  assert(completed.includes("<dd>completed</dd>"), "completed status");
  assert(completed.includes("Example Person"), "employee name");
  assert(completed.includes('href="https://drive.google.com/file/d/lane-c-check"'), "Drive link");
  assert(!completed.includes("Not closed"), "completed row still looked open");
  assert(completed.includes("2026"), "closed time");
  assert(!htmlSection(closedView, "open-contracts", "other-contracts").includes("Lane C completed"), "completed row stayed in open");

  const hr = actorFromSession("hr@pixelette.tech");
  let missingActor = false;
  try {
    await setContractStatus({ ...hr, id: "" }, "1", "open");
  } catch (error) {
    missingActor = error instanceof MissingSessionError;
  }
  assert(missingActor, "missing actor was not rejected");

  const beforeContracts = (await countContracts(OPEN_SUBJECT)) + (await countContracts(NAMED_SUBJECT));
  const beforeAudit = await countAudit();

  let rolledBack = false;
  try {
    await withTransaction(async () => {
      const person = await query<{ id: string; full_name: string }>(
        `select id::text as id, full_name
         from employees
         where deleted_at is null
         order by id
         limit 1`,
      );
      const employee = person.rows[0];
      assert(employee, "no employee to attach");

      await query(
        `insert into contract_requests (subject, status, drive_link, closed_at)
         values ($1, 'open', null, null)`,
        [OPEN_SUBJECT],
      );
      await query(
        `insert into contract_requests (employee_id, subject, status, drive_link)
         values ($1::bigint, $2, 'open', $3)`,
        [employee.id, NAMED_SUBJECT, "https://drive.google.com/file/d/lane-c-check"],
      );

      const listed = await listContractRequests();
      const openRow = listed.find((row) => row.subject === OPEN_SUBJECT);
      const namedRow = listed.find((row) => row.subject === NAMED_SUBJECT);
      assert(openRow, "open row was not listed");
      assert(namedRow, "employee row was not listed");
      assert(openRow.status === "open", "open status");
      assert(openRow.driveLink === null, "open drive link");
      assert(openRow.closedAt === null, "open closed_at");
      assert(openRow.employeeId === null, "open employee id");
      assert(openRow.employeeName === null, "open employee name");
      assert(namedRow.employeeId === employee.id, "employee id");
      assert(namedRow.employeeName === employee.full_name, "employee name");
      assert(namedRow.driveLink === "https://drive.google.com/file/d/lane-c-check", "stored drive link");

      const html = renderQueue(listed);
      assertOpenRowVisible(html, OPEN_SUBJECT);
      const namedCard = article(htmlSection(html, "open-contracts", "other-contracts"), NAMED_SUBJECT);
      assert(namedCard.includes(employee.full_name), "employee name is not visible");
      assert(
        namedCard.includes('href="https://drive.google.com/file/d/lane-c-check"'),
        "Drive link is not visible",
      );

      let rejectedStatus = false;
      try {
        await setContractStatus(hr, openRow.id, "draft");
      } catch (error) {
        rejectedStatus = error instanceof ContractStatusError && error.message === CONTRACT_STATUS_ERROR;
      }
      assert(rejectedStatus, "bad status was not rejected");
      const stillOpen = (await listContractRequests()).find((row) => row.id === openRow.id);
      assert(stillOpen?.status === "open" && stillOpen.closedAt === null, "bad status wrote a row");

      let missing = false;
      try {
        await setContractStatus(hr, "999999999999", "completed");
      } catch (error) {
        missing = error instanceof ContractStatusError && error.message === CONTRACT_MISSING_ERROR;
      }
      assert(missing, "missing row was not rejected");

      const completedRow = await setContractStatus(hr, openRow.id, "completed");
      assert(completedRow.status === "completed", "completed status was not stored");
      const closedAt = completedRow.closedAt;
      assert(closedAt !== null, "completed did not store closed_at");
      const completedAge = Math.abs(Date.now() - new Date(closedAt).getTime());
      assert(completedAge < 15 * 60 * 1000, "closed_at was not now");
      const completedHtml = renderQueue(await listContractRequests());
      const completedCard = article(htmlSection(completedHtml, "other-contracts"), OPEN_SUBJECT);
      assert(completedCard.includes("<dd>completed</dd>"), "completed card");
      assert(!completedCard.includes("Not closed"), "completed card still said not closed");
      assert(
        !htmlSection(completedHtml, "open-contracts", "other-contracts").includes(`>${OPEN_SUBJECT}<`),
        "completed card stayed in the open section",
      );

      const reopened = await setContractStatus(hr, openRow.id, "open");
      assert(reopened.status === "open", "reopen status");
      assert(reopened.closedAt === null, "reopen did not clear closed_at");
      const reopenedHtml = renderQueue(await listContractRequests());
      assertOpenRowVisible(reopenedHtml, OPEN_SUBJECT);

      const voided = await setContractStatus(hr, openRow.id, "voided");
      assert(voided.status === "voided" && voided.closedAt !== null, "voided did not store closed_at");
      const sent = await setContractStatus(hr, openRow.id, "sent");
      assert(sent.status === "sent" && sent.closedAt === null, "sent did not clear closed_at");
      const sentListed = (await listContractRequests()).find((row) => row.id === openRow.id);
      assert(sentListed?.status === "sent" && sentListed.closedAt === null, "list kept a closed time");

      const admin = actorFromSession("admin@pixelette.tech");
      const byAdmin = await setContractStatus(admin, openRow.id, "completed");
      assert(byAdmin.closedAt !== null, "admin complete did not store closed_at");
      const cleared = await setContractStatus(admin, openRow.id, "open");
      assert(cleared.closedAt === null, "admin reopen did not clear closed_at");

      throw new Error("rollback");
    });
  } catch (error) {
    rolledBack = error instanceof Error && error.message === "rollback";
    if (!rolledBack) {
      throw error;
    }
  }
  assert(rolledBack, "contract check did not roll back");
  assert((await countContracts(OPEN_SUBJECT)) + (await countContracts(NAMED_SUBJECT)) === beforeContracts, "check rows were kept");
  assert((await countAudit()) === beforeAudit, "contract check wrote an audit row");
  const errorHtml = renderQueue([], CONTRACT_STATUS_ERROR);
  assert(errorHtml.includes('role="alert"'), "error alert");
  assert(errorHtml.includes(CONTRACT_STATUS_ERROR), "error text");
  console.log("contract checks passed");
}

main()
  .catch((error: unknown) => {
    console.error(error instanceof Error ? error.message : error);
    process.exitCode = 1;
  })
  .finally(async () => {
    await endPool();
  });
