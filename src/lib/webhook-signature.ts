import { createHmac, timingSafeEqual } from "node:crypto";

const MAX_SKEW_MS = 5 * 60 * 1000;

/** `v1=<hex HMAC_SHA256(secret, timestamp + "." + rawBody)>`, timestamp within 5 minutes. */
export function verifyWebhook(
  secret: string,
  timestamp: string | null,
  signature: string | null,
  rawBody: string,
  now: number = Date.now(),
): boolean {
  if (!secret || !timestamp || !signature) return false;
  // Seconds, milliseconds or an ISO date.
  const n = Number(timestamp);
  const sentAt = Number.isFinite(n) ? (n < 1e12 ? n * 1000 : n) : Date.parse(timestamp);
  if (!(Math.abs(now - sentAt) <= MAX_SKEW_MS)) return false;

  const given = /(?:^|,)\s*v1=([0-9a-f]{64})/i.exec(signature)?.[1];
  if (!given) return false;
  const expected = createHmac("sha256", secret).update(`${timestamp}.${rawBody}`).digest();
  return timingSafeEqual(expected, Buffer.from(given, "hex"));
}
