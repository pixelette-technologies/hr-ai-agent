import { createHash, timingSafeEqual } from "node:crypto";
import { dashboardSignerEmails, isDashboardSigner } from "../shell/actor";
import { query } from "../shell/db";
import { hashPassword, verifyPassword } from "./password";

const PASSWORD_ENV: Record<string, string> = {
  "hr@pixelette.tech": "AUTH_PASSWORD_HR",
  "admin@pixelette.tech": "AUTH_PASSWORD_ADMIN",
};

const RECOVERY_ENV: Record<string, string> = {
  "hr@pixelette.tech": "AUTH_RECOVERY_HR",
  "admin@pixelette.tech": "AUTH_RECOVERY_ADMIN",
};

export const MIN_PASSWORD_LENGTH = 12;

function recoveryMatches(input: string, expected: string): boolean {
  if (input.length < MIN_PASSWORD_LENGTH || expected.length < MIN_PASSWORD_LENGTH) {
    return false;
  }
  const left = createHash("sha256").update(input).digest();
  const right = createHash("sha256").update(expected).digest();
  return timingSafeEqual(left, right);
}

export async function ensureSignerPasswords(): Promise<void> {
  const existing = await query<{ email: string }>(
    "select lower(email) as email from dashboard_signers",
  );
  const have = new Set(existing.rows.map((row) => row.email));
  for (const email of dashboardSignerEmails()) {
    if (have.has(email)) {
      continue;
    }
    const envName = PASSWORD_ENV[email];
    const password = envName ? process.env[envName] : undefined;
    if (!envName || !password) {
      throw new Error(`Missing ${envName ?? "password"} for a dashboard signer`);
    }
    const passwordHash = await hashPassword(password);
    await query(
      `insert into dashboard_signers (email, password_hash)
       values ($1, $2)
       on conflict (lower(email)) do nothing`,
      [email, passwordHash],
    );
  }
}

export async function authenticateSigner(
  email: string,
  password: string,
): Promise<{ email: string } | null> {
  await ensureSignerPasswords();
  const normalized = email.trim().toLowerCase();
  if (!isDashboardSigner(normalized) || !password) {
    return null;
  }
  const result = await query<{ password_hash: string }>(
    "select password_hash from dashboard_signers where lower(email) = $1",
    [normalized],
  );
  const passwordHash = result.rows[0]?.password_hash;
  if (!passwordHash) {
    return null;
  }
  const matches = await verifyPassword(password, passwordHash);
  if (!matches) {
    return null;
  }
  return { email: normalized };
}

export async function resetSignerPassword(input: {
  email: string;
  recoveryCode: string;
  password: string;
  confirm: string;
}): Promise<{ ok: true } | { ok: false; reason: "rejected" | "short" | "mismatch" }> {
  await ensureSignerPasswords();
  const email = input.email.trim().toLowerCase();
  const envName = RECOVERY_ENV[email];
  const expected = envName ? process.env[envName] : undefined;
  if (!isDashboardSigner(email) || !expected || !recoveryMatches(input.recoveryCode.trim(), expected)) {
    return { ok: false, reason: "rejected" };
  }
  if (input.password.length < MIN_PASSWORD_LENGTH) {
    return { ok: false, reason: "short" };
  }
  if (input.password !== input.confirm) {
    return { ok: false, reason: "mismatch" };
  }
  const passwordHash = await hashPassword(input.password);
  const updated = await query(
    `update dashboard_signers
     set password_hash = $1, updated_at = now()
     where lower(email) = $2`,
    [passwordHash, email],
  );
  if (updated.rowCount !== 1) {
    return { ok: false, reason: "rejected" };
  }
  return { ok: true };
}
