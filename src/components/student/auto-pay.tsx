"use client";

import { useEffect, useRef, useState } from "react";
import { QrCode, Smartphone } from "lucide-react";
import {
  cancelAutoPayAction,
  checkAutoPayAction,
  startAutoPayAction,
} from "@/app/actions/auto-pay";
import { Button } from "@/components/ui/button";
import { lo } from "@/lib/i18n/lo";
import { formatKip } from "@/lib/money";
import type { AutoPayView } from "@/lib/pay-orders";

const t = lo.autoPay;
const POLL_MS = 3000;

/** The QR as a PNG: photo galleries and banking apps do not take SVG. */
async function toPng(src: string): Promise<Blob | null> {
  const img = new Image();
  img.src = src;
  await img.decode();
  const canvas = document.createElement("canvas");
  canvas.width = canvas.height = 1024;
  const ctx = canvas.getContext("2d");
  if (!ctx) return null;
  ctx.fillStyle = "#fff";
  ctx.fillRect(0, 0, 1024, 1024);
  ctx.drawImage(img, 32, 32, 960, 960);
  return new Promise((resolve) => canvas.toBlob(resolve, "image/png"));
}

/**
 * A one-time QR for exactly the chosen weeks; checks every 3 seconds until the bank confirms.
 * The order lives in the parent (and on the server), so it survives going back or reloading.
 */
export function AutoPay({
  weekCount,
  order,
  onOrder,
  onPaid,
}: {
  weekCount: number;
  order: AutoPayView | null;
  onOrder: (order: AutoPayView | null) => void;
  onPaid: (amount: number) => void;
}) {
  const [left, setLeft] = useState(order?.secondsLeft ?? 0);
  const [creating, setCreating] = useState(false);
  const [cancelling, setCancelling] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [png, setPng] = useState<string | null>(null);
  const callbacks = useRef({ onOrder, onPaid });
  callbacks.current = { onOrder, onPaid };

  const current = order?.weekCount === weekCount ? order : null;
  const waiting = current?.status === "pending" ? current.orderId : null;
  const expiresAt = current?.expiresAt ?? null;
  const qr = current?.qr ?? null;

  useEffect(() => {
    if (current?.status === "success") callbacks.current.onPaid(current.amount);
  }, [current]);

  // One request at a time: the next check is scheduled after the previous one returns.
  useEffect(() => {
    if (!waiting) return;
    let stopped = false;
    let timer: ReturnType<typeof setTimeout>;
    const check = async () => {
      const r = await checkAutoPayAction(waiting).catch(() => null);
      if (stopped) return;
      if (r?.ok && r.data && r.data.status !== "pending") return callbacks.current.onOrder(r.data);
      timer = setTimeout(check, POLL_MS);
    };
    timer = setTimeout(check, POLL_MS);
    return () => {
      stopped = true;
      clearTimeout(timer);
    };
  }, [waiting]);

  // Counted from the expiry time, so it stays right after the phone slept in the banking app.
  useEffect(() => {
    if (!expiresAt) return;
    const tick = () =>
      setLeft(Math.max(0, Math.round((Date.parse(expiresAt) - Date.now()) / 1000)));
    tick();
    const id = setInterval(tick, 1000);
    return () => clearInterval(id);
  }, [expiresAt]);

  // Prepared ahead: saving must happen directly inside the tap.
  useEffect(() => {
    setPng(null);
    if (!qr) return;
    let url: string | null = null;
    let gone = false;
    toPng(qr)
      .then((blob) => {
        if (!blob || gone) return;
        url = URL.createObjectURL(blob);
        setPng(url);
      })
      .catch(() => {});
    return () => {
      gone = true;
      if (url) URL.revokeObjectURL(url);
    };
  }, [qr]);

  async function start() {
    setError(null);
    setCreating(true);
    const r = await startAutoPayAction(weekCount).catch(() => null);
    setCreating(false);
    if (!r?.ok || !r.data) return setError(r && !r.ok ? r.error : lo.errors.generic);
    onOrder(r.data);
  }

  async function cancel() {
    if (!waiting) return;
    setError(null);
    setCancelling(true);
    const r = await cancelAutoPayAction(waiting).catch(() => null);
    setCancelling(false);
    if (!r?.ok || !r.data) return setError(r && !r.ok ? r.error : lo.errors.generic);
    if (r.data.status === "pending") return setError(t.cancelFailed);
    onOrder(r.data.status === "success" ? r.data : null);
  }

  function saveAndOpenBank() {
    if (png) {
      const a = document.createElement("a");
      a.href = png;
      a.download = "qr-payment.png";
      a.click();
    }
    const payload = current?.payload;
    // Give the download a moment before leaving for the banking app.
    if (payload)
      setTimeout(() => (window.location.href = `onepay://qr/${encodeURI(payload)}`), 900);
  }

  if (current?.status === "pending" && qr) {
    const clock = `${Math.floor(left / 60)}:${String(left % 60).padStart(2, "0")}`;
    return (
      <div className="grid place-items-center gap-2 rounded-2xl border-2 p-4 text-center">
        <p className="money text-3xl font-bold text-primary">{formatKip(current.amount)}</p>
        {left > 0 ? (
          <>
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src={qr} alt={t.scan} className="w-full max-w-72 rounded-xl" />
            <p className="text-sm font-bold">{t.scan}</p>
          </>
        ) : null}
        <p className="text-sm font-semibold text-status-pending" aria-live="polite">
          {left > 0 ? t.waiting(clock) : t.checking}
        </p>
        {error ? (
          <p role="alert" className="text-sm font-bold text-status-rejected">
            {error}
          </p>
        ) : null}
        {left > 0 ? (
          <>
            <Button
              type="button"
              variant="chunky"
              size="xl"
              className="mt-2 w-full gap-2"
              disabled={!png}
              onClick={saveAndOpenBank}
            >
              <Smartphone className="size-5" aria-hidden />
              {t.openBank}
            </Button>
            <p className="text-xs text-muted-foreground">{t.openBankHint}</p>
            <Button
              type="button"
              variant="tile"
              className="mt-2 h-11 w-full text-status-rejected"
              disabled={cancelling}
              onClick={cancel}
            >
              {cancelling ? lo.common.loading : t.cancel}
            </Button>
            <p className="text-xs text-muted-foreground">{t.cancelHint}</p>
          </>
        ) : null}
      </div>
    );
  }

  const ended = !!current && current.status !== "success";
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
