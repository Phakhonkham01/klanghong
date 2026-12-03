import Link from "next/link";
import {
  ArrowDownLeft,
  ArrowUpRight,
  CalendarDays,
  ChevronLeft,
  ChevronRight,
  Paperclip,
  Receipt,
  Wallet,
} from "lucide-react";
import { requireSession } from "@/lib/auth";
import { getExpenses, getFundSummary } from "@/lib/data/queries";
import { formatDateLo, formatMonthLo, weekdayLo } from "@/lib/format";
import { lo } from "@/lib/i18n/lo";
import { formatKip } from "@/lib/money";
import { cn } from "@/lib/utils";
import { todayInTz } from "@/lib/week";

export const metadata = { title: lo.nav.classExpenses };

const t = lo.classExpenses;

/** "YYYY-MM" plus or minus some months. */
function shiftMonth(ym: string, by: number): string {
  const [y, m] = ym.split("-").map(Number) as [number, number];
  const i = y * 12 + (m - 1) + by;
  return `${Math.floor(i / 12)}-${String((i % 12) + 1).padStart(2, "0")}`;
}

/** Icon colors that rotate down the list so rows are easy to tell apart (work on light and dark). */
const TINTS = [
  "bg-rose-500/15 text-rose-500",
  "bg-sky-500/15 text-sky-500",
  "bg-amber-500/15 text-amber-500",
  "bg-violet-500/15 text-violet-500",
  "bg-emerald-500/15 text-emerald-500",
];

/** Round prev / next month button inside the card header; faint when there is nowhere to go. */
function StepButton({ to, dir }: { to: string | null; dir: "prev" | "next" }) {
  const Icon = dir === "prev" ? ChevronLeft : ChevronRight;
  const label = dir === "prev" ? t.prevMonth : t.nextMonth;
  if (!to)
    return (
      <span aria-hidden className="grid size-10 shrink-0 place-items-center text-white/35">
        <Icon className="size-5" strokeWidth={3} />
      </span>
    );
  return (
    <Link
      href={`/expenses?m=${to}`}
      scroll={false}
      replace
      aria-label={label}
      className="grid size-10 shrink-0 press-3d place-items-center rounded-full bg-white text-primary [--press-depth:3px] [--press-shade:rgb(0_0_0/0.2)]"
    >
      <Icon className="size-5" strokeWidth={3} aria-hidden />
    </Link>
  );
}

/** Read-only list of class expenses, open to every member, one month at a time. */
export default async function Page({ searchParams }: { searchParams: Promise<{ m?: string }> }) {
  await requireSession();
  const [{ m }, [fund, expenses]] = await Promise.all([
    searchParams,
    Promise.all([getFundSummary(), getExpenses()]),
  ]);

  // Months you can step through: from the oldest expense up to this month (or a later expense).
  const thisMonth = todayInTz().slice(0, 7);
  const keys = expenses.map((e) => e.spent_at.slice(0, 7));
  const newest = [thisMonth, ...keys].sort().at(-1)!;
  const oldest = [thisMonth, ...keys].sort()[0]!;
  const valid = m && /^\d{4}-(0[1-9]|1[0-2])$/.test(m) && m >= oldest && m <= newest;
  const month = valid ? m : thisMonth;
  const list = expenses.filter((e) => e.spent_at.startsWith(month));
  const monthTotal = list.reduce((s, e) => s + e.amount, 0);
  const prev = month > oldest ? shiftMonth(month, -1) : null;
  const next = month < newest ? shiftMonth(month, 1) : null;

  // Fixed colors so the meaning stays clear under every festival theme: in, out, left.
  const tiles = [
    {
      label: t.collected,
      value: fund.totalApproved,
      icon: ArrowDownLeft,
      box: "border-emerald-500/30 bg-emerald-500/10",
      chip: "bg-emerald-500",
      tone: "text-emerald-700 dark:text-emerald-400",
    },
    {
      label: t.spent,
      value: fund.totalExpenses,
      icon: ArrowUpRight,
      box: "border-rose-500/30 bg-rose-500/10",
      chip: "bg-rose-500",
      tone: "text-rose-600 dark:text-rose-400",
    },
    {
      label: t.balance,
      value: fund.balance,
      icon: Wallet,
      box: "border-sky-500/30 bg-sky-500/10",
      chip: "bg-sky-500",
      tone: "text-sky-700 dark:text-sky-400",
    },
  ];

  return (
    <div className="space-y-5 pt-2">
      <div>
        <h1 className="text-2xl font-bold">{t.title}</h1>
        <p className="mt-1 text-sm text-muted-foreground">{t.subtitle}</p>
      </div>

      <dl className="grid grid-cols-3 gap-2">
        {tiles.map((s) => (
          <div key={s.label} className={cn("rounded-2xl border-2 p-3", s.box)}>
            <dt className="flex items-center gap-1.5 text-xs font-bold text-muted-foreground">
              <span
                className={cn(
                  "grid size-5 shrink-0 place-items-center rounded-full text-white",
                  s.chip,
                )}
              >
                <s.icon className="size-3.5" strokeWidth={3} aria-hidden />
              </span>
              {s.label}
            </dt>
            <dd className={cn("mt-1.5 money text-sm font-black sm:text-lg", s.tone)}>
              {formatKip(s.value)}
            </dd>
          </div>
        ))}
      </dl>

      {/* One card: month stepper on top, that month's expenses below. */}
      <section aria-label={t.pickMonth} className="overflow-hidden rounded-2xl border-2">
        <div className="relative flex items-center gap-2 overflow-hidden bg-linear-to-br from-primary via-primary to-brand-shade px-2.5 py-3 text-white">
          {/* soft bubbles, like the home banner */}
          <span
            aria-hidden
            className="pointer-events-none absolute -top-8 left-1/4 size-20 rounded-full bg-white/10"
          />
          <span
            aria-hidden
            className="pointer-events-none absolute -right-4 -bottom-6 size-16 rounded-full bg-white/10"
          />
          <StepButton to={prev} dir="prev" />
          <div className="relative min-w-0 flex-1 text-center" aria-live="polite">
            <h2 className="flex items-center justify-center gap-1.5 text-lg leading-tight font-black">
              <CalendarDays className="size-4.5 text-white/90" strokeWidth={2.6} aria-hidden />
              {formatMonthLo(`${month}-01`)}
            </h2>
            <p className="mt-1 flex items-center justify-center gap-1.5 text-xs font-semibold text-white/85">
              {t.itemCount(list.length)}
              <span className="rounded-full bg-white px-2 py-0.5 money font-black text-status-rejected">
                −{formatKip(monthTotal)}
              </span>
            </p>
          </div>
          <StepButton to={next} dir="next" />
        </div>

        {list.length === 0 ? (
          <div className="flex flex-col items-center gap-2 py-12 text-muted-foreground">
            <Receipt className="size-10 text-primary/50" strokeWidth={1.6} aria-hidden />
            <p className="font-bold">{expenses.length ? t.emptyMonth : t.empty}</p>
          </div>
        ) : (
          <ul className="divide-y-2">
            {list.map((e, i) => (
              <li key={e.id} className="flex items-center gap-3 px-4 py-3">
                <span
                  className={cn(
                    "grid size-10 shrink-0 place-items-center rounded-xl",
                    TINTS[i % TINTS.length],
                  )}
                >
                  <Receipt className="size-5" strokeWidth={2.4} aria-hidden />
                </span>
                <div className="min-w-0 flex-1">
                  <p className="truncate font-bold">{e.title}</p>
                  <p className="flex items-center gap-1.5 text-xs text-muted-foreground">
                    <span className="whitespace-nowrap">
                      <span className="font-bold text-foreground/70">
                        {t.weekday(weekdayLo(e.spent_at))}
                      </span>{" "}
                      {formatDateLo(e.spent_at)}
                    </span>
                    {e.hasReceipt ? (
                      <span className="inline-flex shrink-0 items-center gap-0.5 whitespace-nowrap text-sky">
                        <Paperclip className="size-3" aria-hidden /> {t.hasReceipt}
                      </span>
                    ) : null}
                    {e.note ? <span className="truncate">· {e.note}</span> : null}
                  </p>
                </div>
                <span className="money font-bold whitespace-nowrap text-status-rejected">
                  −{formatKip(e.amount)}
                </span>
              </li>
            ))}
          </ul>
        )}
      </section>
    </div>
  );
}
