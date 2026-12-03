import Link from "next/link";
import {
  ChevronRight,
  CircleCheck,
  Flame,
  KeyRound,
  LogOut,
  TriangleAlert,
  Wallet,
} from "lucide-react";
import { DarkModeRow } from "@/components/student/dark-mode-row";
import { signOutAction } from "@/app/(auth)/actions";
import { AppVersion } from "@/components/layout/app-version";
import { profileLabel, requireSession } from "@/lib/auth";
import { getPayments, getSettings } from "@/lib/data/queries";
import { lo } from "@/lib/i18n/lo";
import { formatKip } from "@/lib/money";
import { buildStudentWeeks, computeStreak, summarizeOutstanding } from "@/lib/status";
import { cn } from "@/lib/utils";

export const metadata = { title: lo.nav.profile };

const rowClass =
  "flex w-full items-center gap-3 px-4 py-3.5 text-left font-bold transition-colors hover:bg-muted/60";

export default async function Page() {
  const { profile, userId } = await requireSession();
  const now = new Date();
  const [settings, payments] = await Promise.all([
    getSettings(),
    getPayments({ studentId: userId }),
  ]);
  const entries = buildStudentWeeks(settings.startDate, payments, now);
  const paidWeeks = entries.filter((e) => e.status === "paid").length;
  const paidTotal = payments
    .filter((p) => p.status === "approved")
    .reduce((s, p) => s + p.amount, 0);
  const outstanding = summarizeOutstanding(entries, settings.weeklyAmount);
  const pct = entries.length ? Math.round((paidWeeks / entries.length) * 100) : 0;

  return (
    <div className="space-y-6 pt-2">
      {/* One card: who you are, your numbers and your progress. */}
      <section className="overflow-hidden rounded-2xl border-2">
        <div className="flex items-center gap-3 p-4">
          <span className="grid size-14 shrink-0 press-3d place-items-center rounded-full bg-sky text-2xl font-black text-white [--press-depth:3px] [--press-shade:var(--sky-shade)]">
            {profile.full_name.replace(/^ນາງ /, "").slice(0, 1)}
          </span>
          <div className="min-w-0 flex-1">
            <h1 className="truncate text-lg leading-tight font-bold">{profile.full_name}</h1>
            <p className="truncate money text-sm font-semibold text-muted-foreground">
              {profileLabel(profile)}
            </p>
          </div>
          <span className="shrink-0 rounded-full bg-accent px-2.5 py-0.5 text-xs font-bold text-accent-foreground">
            {profile.role === "committee"
              ? lo.committee.students.roleCommittee
              : lo.profile.roleStudent}
          </span>
        </div>

        <h2 className="sr-only">{lo.profile.stats}</h2>
        <dl className="grid grid-cols-4 divide-x-2 border-y-2 bg-muted/30">
          {[
            {
              icon: Flame,
              value: String(computeStreak(entries)),
              label: lo.profile.statStreak,
              tone: "text-streak",
            },
            {
              icon: CircleCheck,
              value: String(paidWeeks),
              label: lo.profile.statWeeks,
              tone: "text-status-paid",
            },
            {
              icon: Wallet,
              value: formatKip(paidTotal).replace(/\s?₭$/, ""),
              label: lo.profile.statPaid,
              tone: "text-sky",
            },
            {
              icon: TriangleAlert,
              value: String(outstanding.count),
              label: lo.profile.statOwed,
              tone: outstanding.count ? "text-status-rejected" : "text-muted-foreground",
            },
          ].map((x) => (
            <div key={x.label} className="flex min-w-0 flex-col items-center px-1 py-3 text-center">
              <x.icon className={cn("size-5", x.tone)} strokeWidth={2.6} aria-hidden />
              <dd className="mt-1 max-w-full truncate money text-base leading-tight font-black">
                {x.value}
              </dd>
              <dt className="max-w-full truncate text-[11px] font-semibold text-muted-foreground">
                {x.label}
              </dt>
            </div>
          ))}
        </dl>

        <div className="p-4">
          <div className="flex items-baseline justify-between gap-2">
            <h2 className="text-sm font-bold">{lo.profile.progress}</h2>
            <span className="money text-sm font-black text-primary">{pct}%</span>
          </div>
          <div
            role="progressbar"
            aria-valuemin={0}
            aria-valuemax={100}
            aria-valuenow={pct}
            aria-label={lo.profile.progress}
            className="mt-1.5 h-3.5 overflow-hidden rounded-full bg-muted"
          >
            <div
              className="relative h-full rounded-full bg-primary after:absolute after:inset-x-2 after:top-0.5 after:h-1 after:rounded-full after:bg-white/30"
              style={{ width: `${Math.max(pct, 4)}%` }}
            />
          </div>
          <p className="mt-1.5 text-xs text-muted-foreground">
            {lo.profile.progressLine(paidWeeks, entries.length)}
          </p>
        </div>
      </section>

      {/* Account */}
      <section>
        <h2 className="mb-3 text-lg font-bold">{lo.profile.account}</h2>
        <div className="divide-y-2 overflow-hidden rounded-2xl border-2">
          <DarkModeRow className={rowClass} />
          <Link href="/change-password" className={rowClass}>
            <KeyRound className="size-5 text-sky" strokeWidth={2.6} aria-hidden />
            <span className="flex-1">{lo.profile.changePassword}</span>
            <ChevronRight className="size-5 text-muted-foreground" aria-hidden />
          </Link>
          <form action={signOutAction}>
            <button type="submit" className={cn(rowClass, "text-destructive")}>
              <LogOut className="size-5" strokeWidth={2.6} aria-hidden />
              <span className="flex-1">{lo.nav.logout}</span>
            </button>
          </form>
        </div>
      </section>

      <AppVersion className="text-center" />
    </div>
  );
}
