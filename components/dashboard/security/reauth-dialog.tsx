"use client";

import { FormEvent, useEffect, useRef, useState } from "react";
import { KeyRound, TriangleAlert, X } from "lucide-react";

import { GovernanceRequestError, governanceRequest } from "@/lib/api/governance-client";

/**
 * Step-up authentication for sensitive actions. The API requires a password
 * and a second factor proven within a short window; a stale step-up is
 * refused with REAUTH_REQUIRED and the original action is replayed once this
 * dialog succeeds.
 */
export function ReauthDialog({
  open,
  actionLabel,
  onClose,
  onReauthenticated,
}: {
  open: boolean;
  actionLabel: string;
  onClose: () => void;
  onReauthenticated: () => void;
}) {
  const [password, setPassword] = useState("");
  const [code, setCode] = useState("");
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");
  const inFlight = useRef(false);

  useEffect(() => {
    if (!open) {
      setPassword("");
      setCode("");
      setMessage("");
    }
  }, [open]);

  useEffect(() => {
    if (!open) return;
    function onKey(event: KeyboardEvent) {
      if (event.key === "Escape") onClose();
    }
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [open, onClose]);

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (inFlight.current) return;
    inFlight.current = true;
    setBusy(true);
    setMessage("");
    try {
      await governanceRequest("admin/auth/reauth", { password, code: code.trim() });
      setPassword("");
      setCode("");
      onReauthenticated();
    } catch (error) {
      setMessage(error instanceof GovernanceRequestError ? error.message : "Reauthentication failed.");
    } finally {
      inFlight.current = false;
      setBusy(false);
    }
  }

  if (!open) return null;

  return (
    <div className="fixed inset-0 z-50 grid place-items-center bg-black/70 p-4 backdrop-blur-sm" role="dialog" aria-modal="true" aria-labelledby="reauth-title">
      <form onSubmit={submit} className="nx-panel relative w-full max-w-md p-6">
        <button type="button" onClick={onClose} className="absolute right-4 top-4 text-slate-500 hover:text-slate-200" aria-label="Close">
          <X size={16} />
        </button>
        <div className="mb-4 flex items-center gap-3">
          <div className="grid h-10 w-10 place-items-center rounded-xl border border-[#8b75ff]/30 bg-[#8b75ff]/10 text-[#ded8ff]">
            <KeyRound size={17} />
          </div>
          <div>
            <h2 id="reauth-title" className="text-sm font-semibold text-slate-100">Confirm it is you</h2>
            <p className="mt-0.5 text-xs text-slate-500">{actionLabel}</p>
          </div>
        </div>
        <p className="mb-4 text-[12px] leading-5 text-slate-400">
          This action needs a fresh proof of identity. Enter your password and the current code from your authenticator app (or a recovery code).
        </p>
        <label className="mb-3 block">
          <span className="mb-1.5 block text-[11px] font-bold uppercase tracking-[0.13em] text-slate-500">Password</span>
          <input
            value={password}
            onChange={(event) => setPassword(event.target.value)}
            type="password"
            autoComplete="current-password"
            required
            maxLength={128}
            className="h-10 w-full rounded-lg border border-white/[0.09] bg-black/20 px-3 text-sm text-slate-100 outline-none focus:border-[#8b75ff]/45 focus:ring-2 focus:ring-[#8b75ff]/15"
          />
        </label>
        <label className="mb-3 block">
          <span className="mb-1.5 block text-[11px] font-bold uppercase tracking-[0.13em] text-slate-500">Verification code</span>
          <input
            value={code}
            onChange={(event) => setCode(event.target.value)}
            inputMode="numeric"
            autoComplete="one-time-code"
            required
            minLength={4}
            maxLength={32}
            className="h-10 w-full rounded-lg border border-white/[0.09] bg-black/20 px-3 text-sm tracking-[0.18em] text-slate-100 outline-none focus:border-[#8b75ff]/45 focus:ring-2 focus:ring-[#8b75ff]/15"
            placeholder="6-digit code"
          />
        </label>
        {message ? (
          <p role="alert" className="mb-3 flex gap-2 rounded-lg border border-rose-400/20 bg-rose-400/[0.08] p-3 text-xs leading-5 text-rose-200">
            <TriangleAlert size={15} className="mt-0.5 shrink-0" />
            {message}
          </p>
        ) : null}
        <div className="mt-5 flex justify-end gap-2">
          <button type="button" onClick={onClose} className="rounded-lg border border-white/10 px-3 py-2 text-xs font-semibold text-slate-300 hover:border-white/25">
            Cancel
          </button>
          <button disabled={busy} className="glint deck-button h-9 px-4 text-xs font-bold disabled:cursor-wait disabled:opacity-70">
            {busy ? "Verifying…" : "Confirm and continue"}
          </button>
        </div>
      </form>
    </div>
  );
}
