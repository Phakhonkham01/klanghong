import "server-only";
import {
  cancelGatewayPayment,
  createGatewayPayment,
  getGatewayPayment,
  qrDataUri,
  autoPayEnabled,
} from "@/lib/merchant-pay";
import { toOnePayQr } from "@/lib/onepay-qr";
import { openWeeks } from "@/lib/status";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";
import { MAX_WEEKS_PER_SLIP } from "@/lib/week";
import type { PayOrderRow, PayOrderStatus } from "@/types/database";

/** QR lifetime. The API accepts 45 seconds at least. */
const EXPIRES_IN = 60;
/** How many totals to try when the exact one already has a QR waiting. */
const AMOUNT_TRIES = 12;

export type AutoPayView = {
  orderId: string;
  status: PayOrderStatus;
  amount: number;
  qr: string | null;
  /** QR text in the layout BCEL One's link accepts (the shown image stays LaoQR). */
  payload: string | null;
  weekCount: number;
  expiresAt: string | null;
  secondsLeft: number;
};

export type StartResult =
  { ok: true; order: AutoPayView } | { ok: false; reason: "busy" | "down" | "weeks" };

function view(o: PayOrderRow): AutoPayView {
  return {
    orderId: o.id,
    status: o.status,
    amount: Number(o.amount),
    qr: o.status === "pending" ? o.qr_image : null,
    payload: o.status === "pending" && o.qr_payload ? toOnePayQr(o.qr_payload) : null,
    weekCount: o.week_count,
    expiresAt: o.expires_at,
    secondsLeft: o.expires_at
      ? Math.max(0, Math.round((Date.parse(o.expires_at) - Date.now()) / 1000))
      : 0,
  };
}

const lastAsked = new Map<string, number>();

/**
 * Asks the payment system what happened to an order and applies it. `confirmAny` also re-checks
 * orders we already closed (a webhook may report a payment that arrived after a cancel).
 */
export async function refreshOrder(o: PayOrderRow, confirmAny = false): Promise<PayOrderRow> {
  if (!o.gateway_id || o.settled_at || (o.status !== "pending" && !confirmAny)) return o;
  // All students share one API rate limit.
  if (!confirmAny && Date.now() - (lastAsked.get(o.id) ?? 0) < 2500) return o;
  lastAsked.set(o.id, Date.now());

  const r = await getGatewayPayment(o.gateway_id);
  if (!r.ok || r.payment.id !== o.gateway_id) return o;
  const { status, amount } = r.payment;
  const db = createSupabaseAdminClient();

  if (status === "success") {
    if (amount !== undefined && Number(amount) !== Number(o.amount)) {
      console.error(`pay order ${o.id}: amount mismatch, not credited`);
      return o;
    }
    const { error } = await db.rpc("settle_pay_order", { p_order: o.id });
    if (error) {
      console.error(`pay order ${o.id}: settle failed: ${error.message}`);
      return o;
    }
    lastAsked.delete(o.id);
    return { ...o, status: "success", settled_at: new Date().toISOString() };
  }
  if (status === "expired" || status === "cancelled" || status === "failed") {
    await db.from("pay_orders").update({ status }).eq("id", o.id).is("settled_at", null);
    lastAsked.delete(o.id);
    return { ...o, status };
  }
  return o;
}

async function pendingOrders(studentId: string): Promise<PayOrderRow[]> {
  const { data, error } = await createSupabaseAdminClient()
    .from("pay_orders")
    .select("*")
    .eq("student_id", studentId)
    .eq("status", "pending");
  if (error) throw new Error(`pay orders: ${error.message}`);
  return data ?? [];
}

/** Catches payments made after the student closed the page. Never breaks the page calling it. */
export async function reconcileStudent(studentId: string): Promise<void> {
  if (!autoPayEnabled()) return;
  try {
    for (const o of await pendingOrders(studentId)) await refreshOrder(o);
  } catch (err) {
    console.error("reconcile:", err instanceof Error ? err.message : err);
  }
}

export async function startOrder(studentId: string, weekCount: number): Promise<StartResult> {
  if (!autoPayEnabled()) return { ok: false, reason: "down" };
  if (!Number.isInteger(weekCount) || weekCount < 1 || weekCount > MAX_WEEKS_PER_SLIP) {
    return { ok: false, reason: "weeks" };
  }
  const db = createSupabaseAdminClient();
  const [{ data: settings }, { data: mine }] = await Promise.all([
    db.from("settings").select("start_date, weekly_amount").eq("id", 1).single(),
    db
      .from("payments")
      .select("week_start, status, amount, created_at")
      .eq("student_id", studentId),
  ]);
  if (!settings) return { ok: false, reason: "down" };
  const weekly = Number(settings.weekly_amount);

  // One live QR per student: reuse it, or close it before making another.
  for (const old of await pendingOrders(studentId)) {
    const o = await refreshOrder(old);
    if (o.status === "success") return { ok: true, order: view(o) };
    if (o.status !== "pending") continue;
    const v = view(o);
    if (o.week_count === weekCount && Number(o.weekly_amount) === weekly && v.secondsLeft > 20) {
      return { ok: true, order: v };
    }
    const cancelled = o.gateway_id ? await cancelGatewayPayment(o.gateway_id) : null;
    if (cancelled && !cancelled.ok) return { ok: false, reason: "busy" };
    await db
      .from("pay_orders")
      .update({ status: "cancelled" })
      .eq("id", o.id)
      .is("settled_at", null);
  }

  if (openWeeks(settings.start_date, mine ?? []).length < weekCount) {
    return { ok: false, reason: "weeks" };
  }

  const base = weekly * weekCount;
  const { data: order, error } = await db
    .from("pay_orders")
    .insert({ student_id: studentId, week_count: weekCount, weekly_amount: weekly, amount: base })
    .select("*")
    .single();
  if (error || !order) return { ok: false, reason: "down" };

  let failure: "busy" | "down" = "down";
  for (let extra = 0; extra < AMOUNT_TRIES; extra++) {
    const amount = base + extra;
    const r = await createGatewayPayment({
      amount,
      reference: order.id,
      idempotencyKey: `${order.id}-${amount}`,
      expiresIn: EXPIRES_IN,
    });
    if (!r.ok) {
      if (r.code === "amount_in_use") {
        failure = "busy";
        continue;
      }
      failure = r.code === "rate_limited" ? "busy" : "down";
      break;
    }
    const qr = r.payment.qr?.image ? await qrDataUri(r.payment.qr.image) : null;
    if (!qr) {
      await cancelGatewayPayment(r.payment.id);
      failure = "down";
      break;
    }
    const expires = r.payment.expires_at ?? new Date(Date.now() + EXPIRES_IN * 1000).toISOString();
    const { data: saved } = await db
      .from("pay_orders")
      .update({
        amount,
        gateway_id: r.payment.id,
        qr_image: qr,
        qr_payload: r.payment.qr?.payload ?? null,
        status: "pending",
        expires_at: expires,
      })
      .eq("id", order.id)
      .select("*")
      .single();
    if (saved) return { ok: true, order: view(saved) };
    await cancelGatewayPayment(r.payment.id);
    break;
  }
  await db.from("pay_orders").update({ status: "failed" }).eq("id", order.id);
  return { ok: false, reason: failure };
}

/** The QR a student still has open, so a reloaded page shows it again. */
export async function activeOrder(studentId: string): Promise<AutoPayView | null> {
  if (!autoPayEnabled()) return null;
  try {
    let active: AutoPayView | null = null;
    for (const o of await pendingOrders(studentId)) {
      const now = await refreshOrder(o);
      if (now.status === "pending") active = view(now);
    }
    return active;
  } catch (err) {
    console.error("active order:", err instanceof Error ? err.message : err);
    return null;
  }
}

/** Closes the student's own QR. A payment that already arrived is credited instead. */
export async function cancelOrder(studentId: string, orderId: string): Promise<AutoPayView | null> {
  const db = createSupabaseAdminClient();
  const { data } = await db
    .from("pay_orders")
    .select("*")
    .eq("id", orderId)
    .eq("student_id", studentId)
    .maybeSingle();
  if (!data) return null;
  const o = await refreshOrder(data);
  if (o.status !== "pending" || !o.gateway_id) return view(o);
  const r = await cancelGatewayPayment(o.gateway_id);
  // Refused: it may have just been paid, so ask again what it is now.
  if (!r.ok) return view(await refreshOrder(o, true));
  await db.from("pay_orders").update({ status: "cancelled" }).eq("id", o.id).is("settled_at", null);
  return view({ ...o, status: "cancelled" });
}

/** The student's own order, brought up to date. */
export async function checkOrder(studentId: string, orderId: string): Promise<AutoPayView | null> {
  const { data } = await createSupabaseAdminClient()
    .from("pay_orders")
    .select("*")
    .eq("id", orderId)
    .eq("student_id", studentId)
    .maybeSingle();
  return data ? view(await refreshOrder(data)) : null;
}
