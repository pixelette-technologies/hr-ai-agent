import { createHmac, timingSafeEqual } from "node:crypto";

export function signZoomBody(rawBody: string, timestamp: string, secret: string): string {
  const message = `v0:${timestamp}:${rawBody}`;
  const hash = createHmac("sha256", secret).update(message).digest("hex");
  return `v0=${hash}`;
}

function signaturesMatch(expected: string, received: string): boolean {
  const left = Buffer.from(expected);
  const right = Buffer.from(received);
  if (left.length !== right.length) {
    return false;
  }
  return timingSafeEqual(left, right);
}

export function zoomSignatureIsValid(
  rawBody: string,
  timestamp: string | null,
  signature: string | null,
  secret: string,
): boolean {
  if (!timestamp || !signature || !secret) {
    return false;
  }
  return signaturesMatch(signZoomBody(rawBody, timestamp, secret), signature);
}

export function encryptPlainToken(plainToken: string, secret: string): string {
  return createHmac("sha256", secret).update(plainToken).digest("hex");
}
