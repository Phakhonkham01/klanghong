/**
 * BCEL One's `onepay://qr/…` link refuses the cross-bank LaoQR (tag 38) with "payment channel not
 * supported"; it takes BCEL's own OnePay layout (tag 33). This rewrites one into the other for the
 * same shop, amount and terminal. The layout comes from community libraries, not a BCEL spec.
 */

/** CRC-16/CCITT-FALSE, the checksum at the end of an EMV QR. */
function crc16(text: string): string {
  let crc = 0xffff;
  for (const ch of text) {
    crc ^= ch.charCodeAt(0) << 8;
    for (let i = 0; i < 8; i += 1) crc = (crc & 0x8000 ? (crc << 1) ^ 0x1021 : crc << 1) & 0xffff;
  }
  return crc.toString(16).toUpperCase().padStart(4, "0");
}

const field = (tag: string, value: string) => tag + String(value.length).padStart(2, "0") + value;

/** Tag-length-value: two digits of tag, two of length, then the value. */
function parse(text: string): Map<string, string> {
  const out = new Map<string, string>();
  for (let i = 0; i + 4 <= text.length;) {
    const length = Number(text.slice(i + 2, i + 4));
    if (!Number.isInteger(length)) break;
    out.set(text.slice(i, i + 2), text.slice(i + 4, i + 4 + length));
    i += 4 + length;
  }
  return out;
}

/** Null when the text is not a LaoQR with a shop and an amount. */
export function toOnePayQr(laoQr: string): string | null {
  const top = parse(laoQr);
  const shopId = parse(top.get("38") ?? "").get("03");
  const amount = top.get("54");
  if (!shopId || !amount) return null;
  const terminal = parse(top.get("62") ?? "").get("07");
  const mcc = top.get("52");

  let body =
    field("00", "01") +
    field("01", "11") +
    field("33", field("00", "BCEL") + field("01", "ONEPAY") + field("02", shopId)) +
    (mcc ? field("52", mcc) : "") +
    field("53", "418") +
    field("54", amount) +
    field("58", "LA") +
    field("60", "VTE") +
    (terminal ? field("62", field("07", terminal)) : "") +
    "6304";
  body += crc16(body);
  return body;
}
