"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { CheckCircle2, Info, XCircle } from "lucide-react";

import { ReauthDialog } from "@/components/dashboard/security/reauth-dialog";
import { isReauthError } from "@/lib/api/marketplace-client";

type Parked<T> = {
  action: () => Promise<T>;
  resolve: (value: T) => void;
  reject: (error: unknown) => void;
  label: string;
};

export const CANCELLED_REAUTH_MESSAGE = "Reauthentication was cancelled — your entries are kept; submit again to retry.";

/**
 * Runs an admin mutation; if the backend answers REAUTH_REQUIRED, parks the
 * returned promise, shows the step-up dialog and replays the action once.
 * Callers `await run(...)` and only see success once the action really ran.
 */
export function useGovernedRunner() {
  const queryClient = useQueryClient();
  const [reauthLabel, setReauthLabel] = useState<string | null>(null);
  const parked = useRef<Parked<unknown> | null>(null);
  const [notice, setNotice] = useState<{ message: string; tone: "success" | "danger" | "info" } | null>(null);

  const notify = useCallback((message: string, tone: "success" | "danger" | "info" = "success") => {
    setNotice({ message, tone });
  }, []);

  useEffect(() => {
    if (!notice) return;
    const timer = window.setTimeout(() => setNotice(null), 8000);
    return () => window.clearTimeout(timer);
  }, [notice]);

  const run = useCallback(<T,>(action: () => Promise<T>, label: string): Promise<T> => {
    return action().catch((error: unknown) => {
      if (!isReauthError(error)) throw error;
      return new Promise<T>((resolve, reject) => {
        parked.current = { action, resolve: resolve as (value: unknown) => void, reject, label };
        setReauthLabel(label);
      });
    });
  }, []);

  const closeReauth = useCallback(() => {
    const current = parked.current;
    parked.current = null;
    setReauthLabel(null);
    current?.reject(new Error(CANCELLED_REAUTH_MESSAGE));
  }, []);

  const reauthenticated = useCallback(() => {
    const current = parked.current;
    parked.current = null;
    setReauthLabel(null);
    void queryClient.invalidateQueries({ queryKey: ["broka-admin", "adminAuthStatus"] });
    if (!current) return;
    current.action().then(current.resolve, current.reject);
  }, [queryClient]);

  const reauthElement = (
    <ReauthDialog
      open={reauthLabel !== null}
      actionLabel={reauthLabel ?? "Sensitive action"}
      onClose={closeReauth}
      onReauthenticated={reauthenticated}
    />
  );

  const noticeElement = notice ? (
    <div
      role="status"
      className={`flex items-start gap-2.5 rounded-xl border px-4 py-3 text-xs leading-5 ${
        notice.tone === "danger"
          ? "border-rose-400/25 bg-rose-400/[0.08] text-rose-100"
          : notice.tone === "success"
            ? "border-emerald-400/25 bg-emerald-400/[0.08] text-emerald-100"
            : "border-cyan-400/25 bg-cyan-400/[0.08] text-cyan-100"
      }`}
    >
      {notice.tone === "danger" ? <XCircle size={15} className="mt-0.5 shrink-0" /> : notice.tone === "success" ? <CheckCircle2 size={15} className="mt-0.5 shrink-0" /> : <Info size={15} className="mt-0.5 shrink-0" />}
      <span>{notice.message}</span>
    </div>
  ) : null;

  return { run, notify, reauthElement, noticeElement };
}
