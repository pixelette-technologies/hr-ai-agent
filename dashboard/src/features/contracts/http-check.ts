import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";

const origin = "http://127.0.0.1:3000";

function assert(condition: unknown, message: string): asserts condition {
  if (!condition) {
    throw new Error(message);
  }
}

function loadEnvFile(): void {
  const envPath = fileURLToPath(new URL("../../../.env.local", import.meta.url));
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

async function signIn(email: string, password: string): Promise<string> {
  const csrf = await fetch(`${origin}/api/auth/csrf`);
  const { csrfToken } = (await csrf.json()) as { csrfToken?: string };
  assert(csrfToken, "csrf token missing");
  const posted = await fetch(`${origin}/api/auth/callback/credentials`, {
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
      callbackUrl: `${origin}/contracts`,
    }),
  });
  assert(posted.status >= 300 && posted.status < 400, "sign-in did not redirect");
  return cookieHeader([csrf, posted]);
}

async function main(): Promise<void> {
  loadEnvFile();
  const password = process.env.AUTH_PASSWORD_HR ?? "";
  assert(password.length >= 12, "hr password is not configured");

  const signedOut = await (await fetch(`${origin}/contracts`)).text();
  assert(signedOut.includes("Sign in to read contract requests."), "signed-out gate");
  assert(!signedOut.includes("open-contracts"), "signed-out page listed the queue");
  assert(!signedOut.includes("Save status"), "signed-out page offered a status change");

  const cookie = await signIn("hr@pixelette.tech", password);
  const signedIn = await (
    await fetch(`${origin}/contracts`, { headers: { cookie } })
  ).text();
  assert(signedIn.includes("Contract queue"), "signed-in title");
  assert(signedIn.includes("open-contracts"), "open section");
  assert(signedIn.includes(">Open<"), "open heading");
  assert(signedIn.includes("other-contracts"), "other section");
  assert(signedIn.includes("Sent, completed, and voided"), "closed heading");
  assert(!signedIn.includes("Sign in to read contract requests."), "signed-in page still asked for sign-in");
  assert(!signedIn.includes(password), "page included the password");
  console.log("contract page ok");
}

main().catch((error: unknown) => {
  console.error(error instanceof Error ? error.message : error);
  process.exitCode = 1;
});
