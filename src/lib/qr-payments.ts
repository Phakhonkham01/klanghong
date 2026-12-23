import type { PaymentView } from "@/lib/data/types";
import type { IsoDate } from "@/lib/week";

export interface QrTransfer {
  key: string;
  studentId: string;
  paidAt: string;
  amount: number;
  weeks: IsoDate[];
}

/**
 * One row per bank transfer, so amounts match the bank statement: the weeks paid by one QR are
 * written in one transaction and share the same created_at. Keeps the input order (newest first).
 */
export function groupQrPayments(payments: PaymentView[]): QrTransfer[] {
  const out = new Map<string, QrTransfer>();
  for (const p of payments) {
    if (p.source !== "auto" || p.status !== "approved") continue;
    const key = `${p.student_id}|${p.created_at}`;
    const t = out.get(key) ?? {
      key,
      studentId: p.student_id,
      paidAt: p.created_at,
      amount: 0,
      weeks: [],
    };
    t.amount += p.amount;
    t.weeks.push(p.week_start);
    t.weeks.sort();
    out.set(key, t);
  }
  return [...out.values()];
}
