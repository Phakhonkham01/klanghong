"use client";

import { useEffect, useRef, useState } from "react";
import { QrCode } from "lucide-react";
import { checkAutoPayAction, startAutoPayAction } from "@/app/actions/auto-pay";
import { Button } from "@/components/ui/button";
import { lo } from "@/lib/i18n/lo";
import { formatKip } from "@/lib/money";
import type { AutoPayView } from "@/lib/pay-orders";

const t = lo.autoPay;
const POLL_MS = 3000;

/** A one-time QR for exactly the chosen weeks; checks every 3 seconds until the bank confirms. */
export function AutoPay({
  weekCount,
  onPaid,
}: {
  weekCount: number;
  onPaid: (amount: number) => void;
}) {
  const [order, setOrder] = useState<AutoPayView | null>(null);
  const [left, setLeft] = useState(0);
  const [creating, setCreating] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const paid = useRef(onPaid);
  paid.current = onPaid;

  const waiting = order?.status === "pending" ? order.orderId : null;

  useEffect(() => {
    if (order?.status === "success") paid.current(order.amount);
  }, [order]);

  // One request at a time: the next check is scheduled after the previous one returns.
  useEffect(() => {
    if (!waiting) return;
    let stopped = false;
    let timer: ReturnType<typeof setTimeout>;
    const check = async () => {
      const r = await checkAutoPayAction(waiting).catch(() => null);
      if (stopped) return;
      if (r?.ok && r.data && r.data.status !== "pending") return setOrder(r.data);
      timer = setTimeout(check, POLL_MS);
    };
    timer = setTimeout(check, POLL_MS);
    return () => {
      stopped = true;
      clearTimeout(timer);
    };
  }, [waiting]);

  useEffect(() => {
    if (!waiting) return;
    const id = setInterval(() => setLeft((s) => Math.max(0, s - 1)), 1000);
    return () => clearInterval(id);
  }, [waiting]);

  async function start() {
    setError(null);
    setCreating(true);
    const r = await startAutoPayAction(weekCount).catch(() => null);
    setCreating(false);
    if (!r?.ok || !r.data) return setError(r && !r.ok ? r.error : lo.errors.generic);
    setLeft(r.data.secondsLeft);
    setOrder(r.data);
  }

  if (order?.status === "pending" && order.qr) {
    const clock = `${Math.floor(left / 60)}:${String(left % 60).padStart(2, "0")}`;
    return (
      <div className="grid place-items-center gap-2 rounded-2xl border-2 p-4 text-center">
        <p className="money text-3xl font-bold text-primary">{formatKip(order.amount)}</p>
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img src={order.qr} alt={t.scan} className="w-full max-w-72 rounded-xl" />
        <p className="text-sm font-bold">{t.scan}</p>
        <p className="text-sm font-semibold text-status-pending" aria-live="polite">
          {left > 0 ? t.waiting(clock) : t.checking}
        </p>
      </div>
    );
  }

  const ended = order && order.status !== "success";
  return (
    <div className="grid place-items-center gap-3 rounded-2xl border-2 border-dashed p-6 text-center">
      <QrCode className="size-20 text-muted-foreground" strokeWidth={1.4} aria-hidden />
      {ended ? <p className="text-sm font-bold text-status-rejected">{t.ended}</p> : null}
      {error ? (
        <p role="alert" className="text-sm font-bold text-status-rejected">
          {error}
        </p>
      ) : null}
      <Button
        type="button"
        variant="chunky"
        size="xl"
        className="w-full"
        disabled={creating}
        onClick={start}
      >
        {creating ? lo.common.loading : ended ? t.again : t.create}
      </Button>
      <p className="text-xs text-muted-foreground">{t.hint}</p>
    </div>
  );
}
