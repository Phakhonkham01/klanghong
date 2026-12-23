import { describe, expect, it } from "vitest";
import { toOnePayQr } from "@/lib/onepay-qr";

// Built by the payment gateway's own QR code, for a made-up shop.
const laoQr =
  "00020101021138540016A00526628466257701082771041802030020311mchTEST0001" +
  "5204573453034185405100005802LA5904TEST6003VTE62070703NOY63043E2A";

describe("toOnePayQr", () => {
  it("keeps the shop, amount and terminal in the OnePay layout", () => {
    const out = toOnePayQr(laoQr)!;
    expect(out).toContain("33330004BCEL0106ONEPAY0211mchTEST0001");
    expect(out).toContain("540510000");
    expect(out).toContain("62070703NOY6304");
    expect(out).not.toContain("A005266284662577");
    expect(out).toMatch(/6304[0-9A-F]{4}$/);
  });

  it("refuses other text", () => {
    expect(toOnePayQr("hello")).toBeNull();
  });
});
