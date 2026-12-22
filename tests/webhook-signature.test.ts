import { createHmac } from "node:crypto";
import { describe, expect, it } from "vitest";
import { verifyWebhook } from "@/lib/webhook-signature";

const secret = "test-secret";
const now = 1_800_000_000_000;
const body = '{"type":"payment.success"}';
const sign = (ts: string, b = body) =>
  `v1=${createHmac("sha256", secret).update(`${ts}.${b}`).digest("hex")}`;

describe("verifyWebhook", () => {
  const ts = String(now / 1000);

  it("accepts a fresh, correctly signed body", () => {
    expect(verifyWebhook(secret, ts, sign(ts), body, now)).toBe(true);
  });
  it("rejects a changed body, a wrong signature or no secret", () => {
    expect(verifyWebhook(secret, ts, sign(ts), body + " ", now)).toBe(false);
    expect(verifyWebhook(secret, ts, "v1=" + "0".repeat(64), body, now)).toBe(false);
    expect(verifyWebhook("", ts, sign(ts), body, now)).toBe(false);
  });
  it("rejects a timestamp more than 5 minutes away", () => {
    const old = String(now / 1000 - 301);
    expect(verifyWebhook(secret, old, sign(old), body, now)).toBe(false);
  });
});
