"use client";

import { useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import {
  Check,
  KeyRound,
  LockOpen,
  MoreHorizontal,
  Power,
  RotateCcw,
  Search,
  Upload,
  UserPlus,
  X,
} from "lucide-react";
import { toast } from "sonner";
import {
  createStudentAction,
  decideRegistrationAction,
  importStudentsAction,
  resetOtpQuotaAction,
  resetPasswordAction,
  setActiveAction,
  unlockLoginAction,
  type CreatedAccount,
} from "@/app/actions/students";
import { PhoneInput } from "@/components/phone-input";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogTitle } from "@/components/ui/dialog";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { isMember, type ActionResult, type StudentView } from "@/lib/data/types";
import { formatDateTimeLo } from "@/lib/format";
import { lo } from "@/lib/i18n/lo";
import { OTP } from "@/lib/otp-policy";
import { formatPhone } from "@/lib/phone";
import { cn } from "@/lib/utils";

const t = lo.committee.students;
const field = "h-11 rounded-2xl border-2 px-4 text-base md:text-sm";
type Tab = "pending" | "members" | "inactive";

function tabOf(s: StudentView): Tab {
  if (s.approval === "pending" && s.isActive) return "pending";
  return isMember(s) ? "members" : "inactive";
}

export function StudentsManager({ initial }: { initial: StudentView[] }) {
  const router = useRouter();
  const students = initial;
  const [tab, setTab] = useState<Tab>(() =>
    initial.some((s) => tabOf(s) === "pending") ? "pending" : "members",
  );
  const [query, setQuery] = useState("");
  const [adding, setAdding] = useState(false);
  const [importing, setImporting] = useState(false);
  const [phone, setPhone] = useState("");
  const [name, setName] = useState("");
  const [bulk, setBulk] = useState("");
  const [busy, setBusy] = useState(false);
  const [credentials, setCredentials] = useState<CreatedAccount | null>(null);
  const [resetting, setResetting] = useState<StudentView | null>(null);
  const [newPassword, setNewPassword] = useState("");

  const counts = useMemo(() => {
    const c = { pending: 0, members: 0, inactive: 0 };
    for (const s of students) c[tabOf(s)]++;
    return c;
  }, [students]);

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    const qDigits = q.replace(/\D/g, "").replace(/^0/, "");
    return students.filter((s) => {
      if (tabOf(s) !== tab) return false;
      if (!q) return true;
      return (
        s.name.toLowerCase().includes(q) ||
        (s.code ?? "").toLowerCase().includes(q) ||
        (!!qDigits && (s.phone ?? "").includes(qDigits))
      );
    });
  }, [students, query, tab]);

  async function run<T>(
    fn: () => Promise<ActionResult<T>>,
    ok?: string,
  ): Promise<ActionResult<T> | null> {
    setBusy(true);
    try {
      const r = await fn();
      if (!r.ok) toast.error(r.error);
      else {
        if (ok) toast.success(ok);
        router.refresh();
      }
      return r;
    } catch {
      toast.error(lo.errors.generic);
      return null;
    } finally {
      setBusy(false);
    }
  }

  async function add() {
    const r = await run(() => createStudentAction(phone, name), t.addedPhone);
    if (r?.ok) {
      setPhone("");
      setName("");
      setAdding(false);
    }
  }

  async function importBulk() {
    const r = await run(() => importStudentsAction(bulk));
    if (r?.ok) {
      toast.success(t.importedPhone(r.data.created));
      if (r.data.skipped) toast.warning(t.importSkipped(r.data.skipped));
      setBulk("");
      setImporting(false);
    }
  }

  const nameOf = (s: StudentView) => s.name || (s.phone ? formatPhone(s.phone) : (s.code ?? ""));

  async function reset() {
    if (!resetting) return;
    const who = nameOf(resetting);
    const r = await run(
      () => resetPasswordAction(resetting.id, newPassword.trim()),
      t.resetDone(who),
    );
    if (r?.ok) {
      setResetting(null);
      setCredentials(r.data);
    }
  }

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold">{t.title}</h1>
          <p className="text-sm text-muted-foreground">{t.count(counts.members)}</p>
        </div>
        <div className="flex gap-2">
          <Button variant="tile" className="h-11 px-4" onClick={() => setImporting(true)}>
            <Upload className="size-4" /> {t.import}
          </Button>
          <Button variant="chunky" className="h-11 px-4" onClick={() => setAdding(true)}>
            <UserPlus className="size-4" /> {t.add}
          </Button>
        </div>
      </div>

      <div className="no-scrollbar flex gap-2 overflow-x-auto pb-1" role="group">
        {(["pending", "members", "inactive"] as const).map((k) => (
          <Button
            key={k}
            variant="tile"
            className="h-10 shrink-0 px-3.5"
            aria-pressed={tab === k}
            onClick={() => setTab(k)}
          >
            {k === "pending" ? t.tabPending : k === "members" ? t.tabMembers : t.tabInactive}
            <span
              className={cn(
                "rounded-full px-1.5 money text-xs",
                k === "pending" && counts.pending
                  ? "bg-status-pending-bg text-status-pending"
                  : "opacity-70",
              )}
            >
              {counts[k]}
            </span>
          </Button>
        ))}
      </div>

      <div className="relative">
        <Search className="pointer-events-none absolute top-1/2 left-3.5 size-4 -translate-y-1/2 text-muted-foreground" />
        <Input
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          placeholder={lo.committee.members.search}
          aria-label={lo.committee.members.search}
          className={cn(field, "pl-10")}
        />
      </div>

      {filtered.length === 0 ? (
        <p className="rounded-2xl border-2 border-dashed py-14 text-center text-muted-foreground">
          {tab === "pending"
            ? t.pendingEmpty
            : students.length === 0
              ? t.empty
              : lo.committee.members.noMatch}
        </p>
      ) : (
        <ul className="grid grid-cols-2 gap-3 lg:grid-cols-3 xl:grid-cols-4 2xl:grid-cols-5">
          {filtered.map((s) => {
            const otpUsed = s.otpUsed ?? 0;
            return (
              <li
                key={s.id}
                className={cn(
                  "flex flex-col gap-2.5 rounded-2xl border-2 p-3 sm:p-4",
                  s.lockedUntil && "border-status-rejected/40",
                  !s.isActive && "opacity-60",
                )}
              >
                <div className="flex min-w-0 items-start gap-2.5">
                  <span className="hidden size-9 shrink-0 place-items-center rounded-full bg-sky/15 font-black text-sky sm:grid">
                    {(s.name.replace(/^ນາງ /, "") || "?").slice(0, 1)}
                  </span>
                  <div className="min-w-0 flex-1">
                    <p
                      className={cn(
                        "line-clamp-2 leading-snug font-bold break-words",
                        !s.name && "text-muted-foreground italic",
                      )}
                    >
                      {s.name || t.noName}
                    </p>
                    <p className="truncate money text-xs text-muted-foreground">
                      {s.phone ? formatPhone(s.phone) : s.code}
                    </p>
                  </div>
                  <DropdownMenu>
                    <DropdownMenuTrigger
                      render={
                        <Button
                          variant="ghost"
                          size="icon"
                          className="-mt-1 -mr-1 size-8 shrink-0"
                          aria-label={t.actions}
                        />
                      }
                    >
                      <MoreHorizontal />
                    </DropdownMenuTrigger>
                    <DropdownMenuContent align="end" className="min-w-52">
                      {s.approval === "rejected" ? (
                        <DropdownMenuItem
                          disabled={busy}
                          onClick={() =>
                            run(() => decideRegistrationAction(s.id, "approved"), t.approvedToast)
                          }
                        >
                          <Check /> {t.approve}
                        </DropdownMenuItem>
                      ) : null}
                      {s.lockedUntil ? (
                        <DropdownMenuItem
                          disabled={busy}
                          onClick={() => run(() => unlockLoginAction(s.id), t.unlockDone)}
                        >
                          <LockOpen /> {t.unlock}
                        </DropdownMenuItem>
                      ) : null}
                      {s.phone ? (
                        <DropdownMenuItem
                          disabled={busy}
                          onClick={() => run(() => resetOtpQuotaAction(s.id), t.resetOtpDone)}
                        >
                          <RotateCcw /> {t.resetOtp}
                        </DropdownMenuItem>
                      ) : null}
                      <DropdownMenuItem
                        disabled={busy}
                        onClick={() => {
                          setNewPassword("");
                          setResetting(s);
                        }}
                      >
                        <KeyRound /> {t.resetPassword}
                      </DropdownMenuItem>
                      <DropdownMenuItem
                        disabled={busy}
                        variant={s.isActive ? "destructive" : "default"}
                        onClick={() => run(() => setActiveAction(s.id, !s.isActive))}
                      >
                        <Power /> {s.isActive ? t.deactivate : t.activate}
                      </DropdownMenuItem>
                    </DropdownMenuContent>
                  </DropdownMenu>
                </div>

                <div className="flex flex-wrap gap-1.5 text-[11px] font-bold">
                  {s.phone ? (
                    <span
                      className={cn(
                        "rounded-full bg-muted px-2 py-0.5 text-muted-foreground",
                        otpUsed >= OTP.monthlyLimit && "bg-status-rejected-bg text-status-rejected",
                      )}
                    >
                      {t.otpUsed(otpUsed)}
                    </span>
                  ) : null}
                  {s.phone && s.code ? (
                    <span className="rounded-full bg-muted px-2 py-0.5 money text-muted-foreground">
                      {s.code}
                    </span>
                  ) : null}
                  {s.role === "committee" ? (
                    <span className="rounded-full bg-accent px-2 py-0.5 text-accent-foreground">
                      {t.roleCommittee}
                    </span>
                  ) : null}
                  {s.lockedUntil ? (
                    <span className="rounded-full bg-status-rejected-bg px-2 py-0.5 text-status-rejected">
                      {t.lockedUntil(formatDateTimeLo(s.lockedUntil))}
                    </span>
                  ) : null}
                  {s.approval === "rejected" ? (
                    <span className="rounded-full bg-status-rejected-bg px-2 py-0.5 text-status-rejected">
                      {lo.status.rejected}
                    </span>
                  ) : !s.isActive ? (
                    <span className="rounded-full bg-muted px-2 py-0.5 text-muted-foreground">
                      {t.inactive}
                    </span>
                  ) : null}
                </div>

                {tab === "pending" ? (
                  <div className="mt-auto grid grid-cols-1 gap-2 pt-1 sm:grid-cols-2">
                    <Button
                      variant="chunky-danger"
                      size="sm"
                      className="h-9 px-2"
                      disabled={busy}
                      onClick={() =>
                        run(() => decideRegistrationAction(s.id, "rejected"), t.rejectedToast)
                      }
                    >
                      <X className="size-4" /> {t.reject}
                    </Button>
                    <Button
                      variant="chunky"
                      size="sm"
                      className="h-9 px-2"
                      disabled={busy || s.mustSetName}
                      title={s.mustSetName ? t.noName : undefined}
                      onClick={() =>
                        run(() => decideRegistrationAction(s.id, "approved"), t.approvedToast)
                      }
                    >
                      <Check className="size-4" /> {t.approve}
                    </Button>
                  </div>
                ) : null}
              </li>
            );
          })}
        </ul>
      )}

      <Dialog open={adding} onOpenChange={setAdding}>
        <DialogContent className="gap-3 rounded-3xl p-5 sm:max-w-md">
          <DialogTitle className="text-lg font-bold">{t.add}</DialogTitle>
          <DialogDescription className="sr-only">{t.add}</DialogDescription>
          <PhoneInput
            key={adding ? "open" : "closed"}
            defaultValue={phone}
            onValueChange={setPhone}
            className="h-11 bg-transparent text-base md:text-sm"
          />
          <Input
            value={name}
            onChange={(e) => setName(e.target.value)}
            placeholder={t.name}
            aria-label={t.name}
            maxLength={80}
            className={field}
          />
          <Button variant="chunky" size="xl" className="mt-2" disabled={busy} onClick={add}>
            {lo.common.save}
          </Button>
        </DialogContent>
      </Dialog>

      <Dialog open={importing} onOpenChange={setImporting}>
        <DialogContent className="gap-3 rounded-3xl p-5 sm:max-w-md">
          <DialogTitle className="text-lg font-bold">{t.import}</DialogTitle>
          <DialogDescription>{t.importHintPhone}</DialogDescription>
          <Textarea
            value={bulk}
            onChange={(e) => setBulk(e.target.value)}
            placeholder={"02055551234,ສົມສັກ ໄຊຍະວົງ\n02077778888,ນາງ ແກ້ວ ພົມມະລາ"}
            aria-label={t.import}
            className="min-h-36 rounded-2xl border-2 p-3 money"
          />
          <Button variant="chunky" size="xl" disabled={!bulk.trim() || busy} onClick={importBulk}>
            {t.importCta}
          </Button>
        </DialogContent>
      </Dialog>

      <Dialog open={resetting !== null} onOpenChange={(o) => !o && setResetting(null)}>
        <DialogContent className="gap-3 rounded-3xl p-5 sm:max-w-md">
          <DialogTitle className="text-lg font-bold">{t.resetPassword}</DialogTitle>
          <DialogDescription>
            {resetting ? t.resetConfirm(nameOf(resetting)) : null}
          </DialogDescription>
          <Input
            value={newPassword}
            onChange={(e) => setNewPassword(e.target.value)}
            placeholder={t.newPasswordOptional}
            aria-label={t.newPasswordOptional}
            autoComplete="off"
            autoCapitalize="none"
            spellCheck={false}
            maxLength={72}
            className={field}
          />
          <p className="text-xs text-muted-foreground">{lo.changePassword.hint}</p>
          <Button variant="chunky" size="xl" className="mt-2" disabled={busy} onClick={reset}>
            {t.resetPassword}
          </Button>
        </DialogContent>
      </Dialog>

      <Dialog open={credentials !== null} onOpenChange={(o) => !o && setCredentials(null)}>
        <DialogContent className="gap-3 rounded-3xl p-5 sm:max-w-md">
          <DialogTitle className="text-lg font-bold">{t.tempPasswordTitle}</DialogTitle>
          <DialogDescription>{t.tempPasswordHint}</DialogDescription>
          {credentials ? (
            <div className="flex items-center justify-between gap-3 rounded-2xl border-2 px-3 py-2">
              <span className="min-w-0">
                <span className="block money font-bold">{credentials.code}</span>
                <span className="block truncate text-xs text-muted-foreground">
                  {credentials.name}
                </span>
              </span>
              <code className="rounded-lg bg-muted px-2 py-1 money text-base font-bold select-all">
                {credentials.password}
              </code>
            </div>
          ) : null}
        </DialogContent>
      </Dialog>
    </div>
  );
}
