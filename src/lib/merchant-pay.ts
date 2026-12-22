import "server-only";

/** Merchant Payment API client. The key and secret never leave the server. */

export type GatewayStatus = "pending" | "success" | "expired" | "cancelled" | "failed";

export type GatewayPayment = {
  id: string;
  status: GatewayStatus;
  amount?: number;
  expires_at?: string;
  qr?: { image?: string; payload?: string };
};

export type GatewayResult = { ok: true; payment: GatewayPayment } | { ok: false; code: string };

const baseUrl = () => (process.env.PAYMENT_API_URL || "http://18.143.178.34/v1").replace(/\/$/, "");

export function autoPayEnabled(): boolean {
  return !!(process.env.PAYMENT_API_KEY && process.env.PAYMENT_API_SECRET);
}

async function call(path: string, init: RequestInit = {}): Promise<GatewayResult> {
  const basic = Buffer.from(
    `${process.env.PAYMENT_API_KEY}:${process.env.PAYMENT_API_SECRET}`,
  ).toString("base64");
  try {
    const res = await fetch(`${baseUrl()}${path}`, {
      ...init,
      headers: { ...init.headers, Authorization: `Basic ${basic}` },
      cache: "no-store",
      signal: AbortSignal.timeout(8000),
    });
    const body = await res.json().catch(() => null);
    if (!res.ok) {
      const code = body?.error?.code ?? (res.status >= 500 ? "server_error" : `http_${res.status}`);
      console.error(`payment api ${path.split("/")[1]}: ${res.status} ${code}`);
      return { ok: false, code };
    }
    if (typeof body?.id !== "string" || typeof body?.status !== "string") {
      console.error("payment api: unexpected response shape");
      return { ok: false, code: "bad_response" };
    }
    return { ok: true, payment: body as GatewayPayment };
  } catch (err) {
    console.error("payment api unreachable:", err instanceof Error ? err.name : "error");
    return { ok: false, code: "server_error" };
  }
}

export async function createGatewayPayment(input: {
  amount: number;
  reference: string;
  idempotencyKey: string;
  expiresIn: number;
}): Promise<GatewayResult> {
  const init: RequestInit = {
    method: "POST",
    headers: { "Content-Type": "application/json", "Idempotency-Key": input.idempotencyKey },
    body: JSON.stringify({
      amount: input.amount,
      reference: input.reference,
      expires_in: input.expiresIn,
    }),
  };
  const first = await call("/payments", init);
  // Same idempotency key, so a retry cannot create a second payment.
  return !first.ok && first.code === "server_error" ? call("/payments", init) : first;
}

export const getGatewayPayment = (id: string) => call(`/payments/${encodeURIComponent(id)}`);

export const cancelGatewayPayment = (id: string) =>
  call(`/payments/${encodeURIComponent(id)}/cancel`, { method: "POST" });

/** The QR as a data URI, so the browser never talks to the payment system. */
export async function qrDataUri(image: string): Promise<string | null> {
  if (image.startsWith("data:image/")) return image;
  try {
    const res = await fetch(new URL(image, `${baseUrl()}/`), { signal: AbortSignal.timeout(8000) });
    const type = res.headers.get("content-type")?.split(";")[0] ?? "";
    if (!res.ok || !type.startsWith("image/")) return null;
    return `data:${type};base64,${Buffer.from(await res.arrayBuffer()).toString("base64")}`;
  } catch {
    return null;
  }
}
