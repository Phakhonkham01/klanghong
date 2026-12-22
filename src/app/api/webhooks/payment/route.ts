import { refreshOrder } from "@/lib/pay-orders";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";
import { verifyWebhook } from "@/lib/webhook-signature";

/**
 * payment.success / expired / cancelled. The body is only used to find the order: what happened
 * is then read from the payment API itself before anything is credited.
 */
export async function POST(request: Request) {
  const secret = process.env.PAYMENT_WEBHOOK_SECRET;
  if (!secret) return new Response(null, { status: 404 });

  const raw = await request.text();
  if (raw.length > 64_000) return new Response(null, { status: 413 });
  const ok = verifyWebhook(
    secret,
    request.headers.get("x-webhook-timestamp"),
    request.headers.get("x-webhook-signature"),
    raw,
  );
  if (!ok) return new Response(null, { status: 401 });

  let body: Record<string, unknown>;
  try {
    body = JSON.parse(raw);
  } catch {
    return new Response(null, { status: 400 });
  }
  const nested = (body.data ?? body.payment ?? {}) as Record<string, unknown>;
  const ids = [nested.id, body.payment_id, body.id].filter(
    (x): x is string => typeof x === "string",
  );
  if (!ids.length) return new Response(null, { status: 200 });

  const { data: orders } = await createSupabaseAdminClient()
    .from("pay_orders")
    .select("*")
    .in("gateway_id", ids);
  for (const order of orders ?? []) {
    const after = await refreshOrder(order, true);
    // Ask for a redelivery if the money is confirmed but could not be recorded.
    if (body.type === "payment.success" && !after.settled_at) {
      return new Response(null, { status: 503 });
    }
  }
  return new Response(null, { status: 200 });
}
