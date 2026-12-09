import { readFileSync } from "node:fs";
import { resolve } from "node:path";

function readEnvValue(filePath: string, key: string): string {
  let text = "";
  try {
    text = readFileSync(filePath, "utf8");
  } catch {
    return "";
  }
  for (const line of text.split(/\r?\n/)) {
    const trimmed = line.trim();
    if (!trimmed || trimmed.startsWith("#")) {
      continue;
    }
    const eq = trimmed.indexOf("=");
    if (eq === -1 || trimmed.slice(0, eq) !== key) {
      continue;
    }
    return trimmed.slice(eq + 1).trim().replace(/^["']|["']$/g, "");
  }
  return "";
}

export function zoomWebhookSecret(): string {
  const fromProcess = process.env.ZOOM_WEBHOOK_SECRET_TOKEN?.trim();
  if (fromProcess) {
    return fromProcess;
  }
  const cwd = process.cwd();
  return (
    readEnvValue(resolve(cwd, ".env"), "ZOOM_WEBHOOK_SECRET_TOKEN") ||
    readEnvValue(resolve(cwd, "..", ".env"), "ZOOM_WEBHOOK_SECRET_TOKEN")
  );
}
