"use server";

import { revalidatePath } from "next/cache";
import { requireSession } from "@/lib/auth";
import type { ActionResult } from "@/lib/data/types";
import { lo } from "@/lib/i18n/lo";
import { cancelOrder, checkOrder, startOrder, type AutoPayView } from "@/lib/pay-orders";

function revalidatePaid() {
  for (const p of ["/dashboard", "/history", "/pay", "/profile", "/committee"]) revalidatePath(p);
}

export async function startAutoPayAction(weekCount: number): Promise<ActionResult<AutoPayView>> {
  const { userId } = await requireSession();
  const r = await startOrder(userId, weekCount);
  if (!r.ok) {
    const error = { busy: lo.autoPay.busy, down: lo.autoPay.down, weeks: lo.errors.weekNotPayable };
    return { ok: false, error: error[r.reason] };
  }
  if (r.order.status === "success") revalidatePaid();
  return { ok: true, data: r.order };
}

export async function checkAutoPayAction(orderId: string): Promise<ActionResult<AutoPayView>> {
  const { userId } = await requireSession();
  const order = await checkOrder(userId, String(orderId));
  if (!order) return { ok: false, error: lo.errors.generic };
  if (order.status === "success") revalidatePaid();
  return { ok: true, data: order };
}

export async function cancelAutoPayAction(orderId: string): Promise<ActionResult<AutoPayView>> {
  const { userId } = await requireSession();
  const order = await cancelOrder(userId, String(orderId));
  if (!order) return { ok: false, error: lo.errors.generic };
  if (order.status === "success") revalidatePaid();
  return { ok: true, data: order };
}
