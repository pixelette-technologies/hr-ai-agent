import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { authenticateSigner, resetSignerPassword } from "../src/auth/signers";
import { endPool, query } from "../src/shell/db";

function loadEnvFile(): void {
  const envPath = fileURLToPath(new URL("../.env.local", import.meta.url));
  for (const line of readFileSync(envPath, "utf8").split(/\r?\n/)) {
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

function assert(condition: unknown, message: string): asserts condition {
  if (!condition) {
    throw new Error(message);
  }
}

function visible(html: string): string {
  return html.replace(/<!--.*?-->/g, "");
}

function cookieHeader(responses: Response[]): string {
  const jar = new Map<string, string>();
  for (const response of responses) {
    for (const cookie of response.headers.getSetCookie()) {
      const pair = cookie.split(";")[0] ?? "";
      const eq = pair.indexOf("=");
      if (eq === -1) {
        continue;
      }
      jar.set(pair.slice(0, eq), pair.slice(eq + 1));
    }
  }
  return [...jar.entries()].map(([key, value]) => `${key}=${value}`).join("; ");
}

async function signIn(
  email: string,
  password: string,
): Promise<{ status: number; location: string | null; cookies: string; html: string }> {
  const csrf = await fetch("http://localhost:3000/api/auth/csrf");
  const { csrfToken } = (await csrf.json()) as { csrfToken?: string };
  assert(csrfToken, "csrf token missing");
  const posted = await fetch("http://localhost:3000/api/auth/callback/credentials", {
    method: "POST",
    redirect: "manual",
    headers: {
      "content-type": "application/x-www-form-urlencoded",
      cookie: cookieHeader([csrf]),
    },
    body: new URLSearchParams({
      csrfToken,
      email,
      password,
      callbackUrl: "http://localhost:3000/",
    }),
  });
  const cookies = [...posted.headers.getSetCookie()]
    .map((cookie) => {
      const [pair, ...attrs] = cookie.split(";");
      const name = pair?.split("=")[0] ?? "";
      const valueLength = pair ? pair.length - name.length - 1 : 0;
      return `${name}:${valueLength}${attrs.join("")}`;
    })
    .join(" | ");
  const home = await fetch("http://localhost:3000/", {
    headers: { cookie: cookieHeader([csrf, posted]) },
  });
  return {
    status: posted.status,
    location: posted.headers.get("location"),
    cookies,
    html: await home.text(),
  };
}

async function main(): Promise<void> {
  loadEnvFile();
  const hrPassword = process.env.AUTH_PASSWORD_HR ?? "";
  const adminPassword = process.env.AUTH_PASSWORD_ADMIN ?? "";
  const hrRecovery = process.env.AUTH_RECOVERY_HR ?? "";
  assert(hrPassword && adminPassword && hrRecovery, "signer env is incomplete");

  assert((await authenticateSigner("hr@pixelette.tech", "not-the-password")) === null, "bad password");
  assert(
    (await authenticateSigner("hr@pixelette.tech", hrPassword))?.email === "hr@pixelette.tech",
    "hr password",
  );

  const temporary = `${hrPassword}x`;
  const changed = await resetSignerPassword({
    email: "hr@pixelette.tech",
    recoveryCode: hrRecovery,
    password: temporary,
    confirm: temporary,
  });
  assert(changed.ok, "password reset");
  assert((await authenticateSigner("hr@pixelette.tech", hrPassword)) === null, "old password still worked");
  assert(
    (await authenticateSigner("hr@pixelette.tech", temporary))?.email === "hr@pixelette.tech",
    "new password",
  );
  const restored = await resetSignerPassword({
    email: "hr@pixelette.tech",
    recoveryCode: hrRecovery,
    password: hrPassword,
    confirm: hrPassword,
  });
  assert(restored.ok, "password restore");

  const rejected = await resetSignerPassword({
    email: "hr@pixelette.tech",
    recoveryCode: "not-the-recovery-code",
    password: temporary,
    confirm: temporary,
  });
  assert(!rejected.ok && rejected.reason === "rejected", "bad recovery code");

  const hr = visible((await signIn("hr@pixelette.tech", hrPassword)).html);
  assert(hr.includes("hr@pixelette.tech"), "hr session");
  assert(hr.includes("Today"), "today title");
  assert(hr.includes("Needs you"), "needs you");
  assert(hr.includes("Present"), "present count");
  assert(hr.includes("Late"), "late count");
  assert(hr.includes("On leave"), "on leave count");
  assert(hr.includes("Recorded rows:"), "recorded rows");
  assert(hr.includes("Active headcount:"), "active headcount");
  assert(!hr.includes("Role HR"), "permission dump role");
  assert(!hr.includes("Change directory:"), "directory permission dump");
  assert(!hr.includes("Correct attendance:"), "attendance permission dump");
  assert(!hr.includes("Edit leave balances:"), "leave permission dump");
  assert(!hr.includes("No features are linked."), "empty nav copy");
  assert(!hr.includes('id="feature-nav"'), "feature nav");
  assert(!hr.includes("/features/"), "feature href");
  assert(!hr.includes("Sign up"), "sign up link");

  const admin = visible((await signIn("admin@pixelette.tech", adminPassword)).html);
  assert(admin.includes("admin@pixelette.tech"), "admin session");
  assert(admin.includes("Today"), "admin today");
  assert(admin.includes("Needs you"), "admin needs you");
  assert(admin.includes("Present"), "admin present");
  assert(admin.includes("Late"), "admin late");
  assert(admin.includes("On leave"), "admin on leave");
  assert(admin.includes("Recorded rows:"), "admin recorded rows");
  assert(admin.includes("Active headcount:"), "admin headcount");
  assert(!admin.includes("Role ADMIN"), "admin permission dump");
  assert(!admin.includes("Change directory:"), "admin directory dump");
  assert(!admin.includes("Correct attendance:"), "admin attendance dump");
  assert(!admin.includes("Edit leave balances:"), "admin leave dump");
  assert(!admin.includes("No features are linked."), "admin empty nav copy");
  assert(!admin.includes('id="feature-nav"'), "admin feature nav");

  const stranger = visible((await signIn("someone@example.com", hrPassword)).html);
  assert(!stranger.includes("Role HR"), "stranger session");
  assert(!stranger.includes("Role ADMIN"), "stranger admin session");
  assert(stranger.includes("Sign in to read today."), "signed out home");
  assert(!stranger.includes("Needs you"), "signed out needs you");
  assert(!stranger.includes("No features are linked."), "signed out empty nav");
  assert(!stranger.includes('id="feature-nav"'), "signed out feature nav");
  assert(!stranger.includes("Change directory:"), "signed out permission dump");

  const employees = await query<{ n: number }>(
    "select count(*)::int as n from employees",
  );
  const signers = await query<{ n: number }>("select count(*)::int as n from dashboard_signers");
  assert(Number(employees.rows[0]?.n) === 2, "employee count");
  assert(Number(signers.rows[0]?.n) === 2, "signer count");
  console.log("sign-in checks passed");
}

main()
  .catch((error: unknown) => {
    console.error(error instanceof Error ? error.message : error);
    process.exitCode = 1;
  })
  .finally(async () => {
    await endPool();
  });
