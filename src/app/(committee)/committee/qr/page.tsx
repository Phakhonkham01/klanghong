import Link from "next/link";
import { Inbox, QrCode } from "lucide-react";
import { StatTile } from "@/components/committee/bits";
import { requireSession } from "@/lib/auth";
import { getPayments, getStudents } from "@/lib/data/queries";
import { studentLabel } from "@/lib/data/types";
import { formatDateTimeLo, formatWeekRange } from "@/lib/format";
import { lo } from "@/lib/i18n/lo";
import { formatKip } from "@/lib/money";
import { groupQrPayments } from "@/lib/qr-payments";
import { currentWeekStart } from "@/lib/week";

export const metadata = { title: lo.nav.qr };

const t = lo.committee.qr;

export default async function Page() {
  await requireSession("committee");
  const [payments, students] = await Promise.all([getPayments(), getStudents()]);
  const byId = new Map(students.map((s) => [s.id, s]));
  const transfers = groupQrPayments(payments);
  const sum = (rows: { amount: number }[]) => rows.reduce((s, r) => s + r.amount, 0);
  const week = currentWeekStart(new Date());

  return (
    <div className="space-y-5">
      <div>
        <h1 className="flex items-center gap-2 text-2xl font-bold">
          <QrCode className="size-7" strokeWidth={2.4} aria-hidden />
          {t.title}
        </h1>
        <p className="mt-1 text-sm text-muted-foreground">{t.hint}</p>
      </div>

      <div className="grid gap-3 sm:grid-cols-3">
        <StatTile icon={QrCode} label={t.total} value={formatKip(sum(transfers))} />
        <StatTile
          icon={QrCode}
          label={t.thisWeek}
          value={formatKip(
            sum(payments.filter((p) => p.source === "auto" && p.week_start === week)),
          )}
        />
        <StatTile icon={QrCode} label={t.count} value={transfers.length} />
      </div>

      {transfers.length === 0 ? (
        <div className="flex flex-col items-center gap-2 rounded-2xl border-2 border-dashed py-14 text-muted-foreground">
          <Inbox className="size-10" strokeWidth={1.6} aria-hidden />
          <p className="font-bold">{t.empty}</p>
        </div>
      ) : (
        <ol className="space-y-2">
          {transfers.map((x) => {
            const student = byId.get(x.studentId);
            return (
              <li key={x.key}>
                <Link
                  href={`/committee/members/${x.studentId}`}
                  className="flex items-center gap-3 rounded-2xl border-2 p-3 hover:bg-muted/50"
                >
                  <span className="grid size-10 shrink-0 place-items-center rounded-full bg-gold/20">
                    <QrCode className="size-5" strokeWidth={2.6} aria-hidden />
                  </span>
                  <span className="min-w-0 flex-1">
                    <span className="block truncate font-bold">
                      {student?.name || (student ? studentLabel(student) : "")}
                    </span>
                    <span className="block truncate text-xs text-muted-foreground">
                      {formatDateTimeLo(x.paidAt)}
                    </span>
                    <span className="block text-xs text-muted-foreground">
                      {x.weeks.map((w) => formatWeekRange(w)).join(", ")}
                    </span>
                  </span>
                  <span className="shrink-0 money font-bold text-status-paid">
                    +{formatKip(x.amount)}
                  </span>
                </Link>
              </li>
            );
          })}
        </ol>
      )}
    </div>
  );
}
