"use client";

import { useEffect, useState } from "react";
import { KeyRound } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogTitle } from "@/components/ui/dialog";
import { lo } from "@/lib/i18n/lo";

const DONE_KEY = "klanghong:moved-notice-done";
const t = lo.movedNotice;
// Only the server that received the move sets this; other deployments keep their passwords.
const ENABLED = process.env.NEXT_PUBLIC_MOVED_NOTICE === "1";

/**
 * Shown on the sign-in page after the move to a new server, where old passwords no longer work.
 * No close button and no outside-click dismissal: the reader picks one of the two buttons.
 */
export function MovedNotice({ onReset }: { onReset: () => void }) {
  const [open, setOpen] = useState(false);

  // Read after mount: the server has no localStorage.
  useEffect(() => {
    if (!ENABLED) return;
    try {
      setOpen(!localStorage.getItem(DONE_KEY));
    } catch {
      setOpen(true);
    }
  }, []);

  function alreadyDone() {
    try {
      localStorage.setItem(DONE_KEY, "1");
    } catch {
      // Private mode: the notice simply shows again next time.
    }
    setOpen(false);
  }

  return (
    <Dialog open={open}>
      <DialogContent showCloseButton={false} className="gap-4 rounded-3xl p-6 text-center">
        <div className="mx-auto grid size-16 place-items-center rounded-2xl bg-primary text-primary-foreground">
          <KeyRound className="size-8" />
        </div>
        <DialogTitle className="text-xl font-bold">{t.title}</DialogTitle>
        <DialogDescription className="text-base leading-relaxed">{t.body}</DialogDescription>
        <p className="text-sm text-muted-foreground">{t.steps}</p>
        <Button
          type="button"
          variant="chunky"
          size="xl"
          className="w-full"
          onClick={() => {
            setOpen(false);
            onReset();
          }}
        >
          {t.reset}
        </Button>
        <button
          type="button"
          onClick={alreadyDone}
          className="text-sm font-bold text-muted-foreground underline underline-offset-4 hover:text-foreground"
        >
          {t.done}
        </button>
      </DialogContent>
    </Dialog>
  );
}
