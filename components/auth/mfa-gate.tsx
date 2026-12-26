"use client";

import { ArrowRight, Check, Copy, KeyRound, LogOut, QrCode, ShieldCheck, TriangleAlert } from "lucide-react";
import { FormEvent, useRef, useState } from "react";
import { useRouter } from "next/navigation";

import type { AdminAuthStatus } from "@/lib/api/governance-schemas";

type Phase = "challenge" | "enroll-password" | "enroll-code" | "recovery-codes";

type GateError = { message: string; code?: string };

function errorFrom(payload: unknown, fallback: string): GateError {
  if (payload && typeof payload === "object" && !Array.isArray(payload)) {
    const record = payload as Record<string, unknown>;
    return {
      message: typeof record.message === "string" && record.message.trim() ? record.message : fallback,
      code: typeof record.code === "string" ? record.code : undefined,
    };
  }
  return { message: fallback };
}

/**
 * Mandatory administrator MFA gate.
 *
 * Rendered on /mfa for any live administrator session whose TOTP challenge is
 * outstanding, or who has not enrolled an authenticator yet. Every credential
 * (password, TOTP code, recovery code) is sent in a POST body to the
 * same-origin proxy; nothing is written to browser storage. The secret is only
 * ever held in component state for the enrollment that requested it, and the
 * one-time recovery codes disappear as soon as the administrator leaves.
 */
export function MfaGate({ status, displayName }: { status: AdminAuthStatus; displayName: string }) {
  const router = useRouter();
  const [phase, setPhase] = useState<Phase>(status.mfa_status === "enroll" ? "enroll-password" : "challenge");
  const [useRecovery, setUseRecovery] = useState(false);
  const [password, setPassword] = useState("");
  const [code, setCode] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<GateError | null>(null);
  const [enrollment, setEnrollment] = useState<{ secret: string; otpauthUri: string; issuer: string } | null>(null);
  const [recoveryCodes, setRecoveryCodes] = useState<string[]>([]);
  const [copied, setCopied] = useState<"secret" | "codes" | null>(null);
  const inFlight = useRef(false);

  async function post<T>(path: string, body: unknown, fallback: string): Promise<T> {
    const response = await fetch(`/api/broka/${path}`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      credentials: "same-origin",
      body: JSON.stringify(body),
    });
    const payload = await response.json().catch(() => ({}));
    if (!response.ok) throw errorFrom(payload, fallback);
    return payload as T;
  }

  function run(task: () => Promise<void>) {
    return async (event?: FormEvent<HTMLFormElement>) => {
      event?.preventDefault();
      if (inFlight.current) return;
      inFlight.current = true;
      setBusy(true);
      setError(null);
      try {
        await task();
      } catch (caught) {
        const failure = caught as GateError;
        setError({ message: failure.message ?? "Unable to complete verification.", code: failure.code });
        setCode("");
      } finally {
        inFlight.current = false;
        setBusy(false);
      }
    };
  }

  const verifySession = run(async () => {
    await post("admin/auth/mfa/verify", { code: code.trim() }, "Invalid or expired verification code.");
    setCode("");
    router.replace("/");
    router.refresh();
  });

  const startEnrollment = run(async () => {
    const started = await post<{ secret: string; otpauth_uri: string; issuer: string }>(
      "admin/auth/mfa/enroll/start",
      { password },
      "Unable to start MFA enrollment.",
    );
    setPassword("");
    setEnrollment({ secret: started.secret, otpauthUri: started.otpauth_uri, issuer: started.issuer });
    setPhase("enroll-code");
  });

  const finishEnrollment = run(async () => {
    const verified = await post<{ recovery_codes: string[] }>(
      "admin/auth/mfa/enroll/verify",
      { code: code.trim() },
      "Invalid verification code. Check your authenticator and try again.",
    );
    setCode("");
    setRecoveryCodes(verified.recovery_codes);
    setPhase("recovery-codes");
  });

  async function copy(value: string, which: "secret" | "codes") {
    try {
      await navigator.clipboard.writeText(value);
      setCopied(which);
      window.setTimeout(() => setCopied(null), 2000);
    } catch {
      setCopied(null);
    }
  }

  async function signOut() {
    try {
      await fetch("/api/auth/logout", { method: "POST", credentials: "same-origin" });
    } finally {
      window.location.assign("/login?reason=session");
    }
  }

  const heading =
    phase === "recovery-codes"
      ? "Save your recovery codes"
      : phase === "enroll-password"
        ? "Set up multi-factor authentication"
        : phase === "enroll-code"
          ? "Verify your authenticator"
          : "Two-factor verification required";

  const subheading =
    phase === "recovery-codes"
      ? "These codes are shown once. Each one signs this account in when the authenticator is unavailable."
      : phase === "enroll-password"
        ? "Administrator tools require a time-based one-time code. Confirm your password to begin enrollment."
        : phase === "enroll-code"
          ? "Add the key below to your authenticator app, then enter the 6-digit code it shows."
          : `${displayName}, enter the current code from your authenticator app to continue.`;

  return (
    <main className="relative flex min-h-screen items-center justify-center overflow-hidden bg-[#05060d] px-5 py-10">
      <div className="deck-grain" aria-hidden="true" />
      <div className="deck-vignette" aria-hidden="true" />
      <img src="/brand/nexus-aurora.webp" alt="" aria-hidden="true" className="pointer-events-none absolute inset-0 h-full w-full object-cover opacity-25 mix-blend-screen" />
      <section className="nx-panel relative w-full max-w-md overflow-hidden p-6 shadow-2xl shadow-black/50 sm:p-7">
        <div className="spectrum-rule pointer-events-none absolute inset-x-16 top-0" aria-hidden="true" />
        <div className="relative mb-6 mt-2 flex items-center gap-3">
          <div className="hologram grid h-11 w-11 place-items-center rounded-xl border border-[#8b75ff]/30 bg-[#8b75ff]/10 text-[#ded8ff]">
            {phase === "recovery-codes" ? <Check size={19} /> : phase === "enroll-code" ? <QrCode size={19} /> : <KeyRound size={19} />}
          </div>
          <div className="min-w-0">
            <h1 className="text-base font-semibold text-slate-100">{heading}</h1>
            <p className="mt-0.5 text-xs text-slate-500">BROKA administrator security</p>
          </div>
        </div>
        <p className="mb-5 text-[13px] leading-6 text-slate-400">{subheading}</p>

        {phase === "challenge" ? (
          <form onSubmit={verifySession} className="space-y-4">
            <label className="block">
              <span className="mb-2 block text-[11px] font-bold uppercase tracking-[0.13em] text-slate-500">
                {useRecovery ? "Recovery code" : "Verification code"}
              </span>
              <input
                value={code}
                onChange={(event) => setCode(event.target.value)}
                inputMode={useRecovery ? "text" : "numeric"}
                autoComplete="one-time-code"
                autoFocus
                required
                minLength={4}
                maxLength={32}
                className="h-11 w-full rounded-lg border border-white/[0.09] bg-black/20 px-3 text-sm tracking-[0.2em] text-slate-100 outline-none transition placeholder:tracking-normal placeholder:text-slate-700 focus:border-[#8b75ff]/45 focus:ring-2 focus:ring-[#8b75ff]/15"
                placeholder={useRecovery ? "One of your recovery codes" : "6-digit code"}
              />
            </label>
            <button type="button" onClick={() => { setUseRecovery((current) => !current); setCode(""); setError(null); }} className="text-[11px] font-semibold text-[#9d8cff] underline-offset-4 hover:underline">
              {useRecovery ? "Use an authenticator code instead" : "Lost your authenticator? Use a recovery code"}
            </button>
            {error ? <p role="alert" className="flex gap-2 rounded-lg border border-rose-400/20 bg-rose-400/[0.08] p-3 text-xs leading-5 text-rose-200"><TriangleAlert size={15} className="mt-0.5 shrink-0" />{error.message}</p> : null}
            <button disabled={busy} className="glint deck-button h-11 w-full justify-center px-4 text-sm font-bold disabled:cursor-wait disabled:opacity-70">
              {busy ? "Verifying…" : "Verify and continue"}
              <ArrowRight size={16} />
            </button>
          </form>
        ) : null}

        {phase === "enroll-password" ? (
          <form onSubmit={startEnrollment} className="space-y-4">
            <label className="block">
              <span className="mb-2 block text-[11px] font-bold uppercase tracking-[0.13em] text-slate-500">Account password</span>
              <input
                value={password}
                onChange={(event) => setPassword(event.target.value)}
                type="password"
                autoComplete="current-password"
                autoFocus
                required
                maxLength={128}
                className="h-11 w-full rounded-lg border border-white/[0.09] bg-black/20 px-3 text-sm text-slate-100 outline-none transition placeholder:text-slate-700 focus:border-[#8b75ff]/45 focus:ring-2 focus:ring-[#8b75ff]/15"
                placeholder="Your BROKA password"
              />
            </label>
            {error ? <p role="alert" className="flex gap-2 rounded-lg border border-rose-400/20 bg-rose-400/[0.08] p-3 text-xs leading-5 text-rose-200"><TriangleAlert size={15} className="mt-0.5 shrink-0" />{error.message}</p> : null}
            <button disabled={busy} className="glint deck-button h-11 w-full justify-center px-4 text-sm font-bold disabled:cursor-wait disabled:opacity-70">
              {busy ? "Preparing enrollment…" : "Continue"}
              <ArrowRight size={16} />
            </button>
          </form>
        ) : null}

        {phase === "enroll-code" && enrollment ? (
          <form onSubmit={finishEnrollment} className="space-y-4">
            <div className="nx-inset rounded-xl p-4">
              <p className="text-[11px] font-bold uppercase tracking-[0.13em] text-slate-500">Setup key ({enrollment.issuer})</p>
              <div className="mt-2 flex items-center gap-2">
                <code className="min-w-0 flex-1 break-all rounded-lg bg-black/30 px-3 py-2 font-mono text-[13px] tracking-[0.12em] text-slate-100">{enrollment.secret}</code>
                <button type="button" onClick={() => copy(enrollment.secret, "secret")} className="grid h-9 w-9 shrink-0 place-items-center rounded-lg border border-white/10 text-slate-300 hover:border-white/25" aria-label="Copy setup key">
                  {copied === "secret" ? <Check size={15} className="text-emerald-300" /> : <Copy size={15} />}
                </button>
              </div>
              <a href={enrollment.otpauthUri} className="mt-3 inline-flex items-center gap-1.5 text-[11px] font-semibold text-[#9d8cff] underline-offset-4 hover:underline">
                <QrCode size={13} /> Open in authenticator app
              </a>
            </div>
            <label className="block">
              <span className="mb-2 block text-[11px] font-bold uppercase tracking-[0.13em] text-slate-500">6-digit code from the app</span>
              <input
                value={code}
                onChange={(event) => setCode(event.target.value)}
                inputMode="numeric"
                autoComplete="one-time-code"
                autoFocus
                required
                minLength={4}
                maxLength={32}
                className="h-11 w-full rounded-lg border border-white/[0.09] bg-black/20 px-3 text-sm tracking-[0.2em] text-slate-100 outline-none transition placeholder:tracking-normal placeholder:text-slate-700 focus:border-[#8b75ff]/45 focus:ring-2 focus:ring-[#8b75ff]/15"
                placeholder="000000"
              />
            </label>
            {error ? <p role="alert" className="flex gap-2 rounded-lg border border-rose-400/20 bg-rose-400/[0.08] p-3 text-xs leading-5 text-rose-200"><TriangleAlert size={15} className="mt-0.5 shrink-0" />{error.message}</p> : null}
            <button disabled={busy} className="glint deck-button h-11 w-full justify-center px-4 text-sm font-bold disabled:cursor-wait disabled:opacity-70">
              {busy ? "Verifying…" : "Enable MFA"}
              <ArrowRight size={16} />
            </button>
          </form>
        ) : null}

        {phase === "recovery-codes" ? (
          <div className="space-y-4">
            <div className="nx-inset rounded-xl p-4">
              <div className="grid grid-cols-2 gap-2">
                {recoveryCodes.map((recoveryCode) => (
                  <code key={recoveryCode} className="rounded-lg bg-black/30 px-3 py-2 text-center font-mono text-[13px] tracking-[0.08em] text-slate-100">{recoveryCode}</code>
                ))}
              </div>
              <button type="button" onClick={() => copy(recoveryCodes.join("\n"), "codes")} className="mt-3 inline-flex items-center gap-1.5 text-[11px] font-semibold text-[#9d8cff] underline-offset-4 hover:underline">
                {copied === "codes" ? <Check size={13} className="text-emerald-300" /> : <Copy size={13} />}
                {copied === "codes" ? "Copied" : "Copy all codes"}
              </button>
            </div>
            <p className="flex items-start gap-2 text-[11.5px] leading-5 text-slate-400">
              <ShieldCheck size={15} className="mt-0.5 shrink-0 text-emerald-300" />
              Only hashes are stored on the server. If you leave this page without saving them, generate a new set from Settings → Security.
            </p>
            <button
              type="button"
              onClick={() => { setRecoveryCodes([]); router.replace("/"); router.refresh(); }}
              className="glint deck-button h-11 w-full justify-center px-4 text-sm font-bold"
            >
              I have saved these codes
              <ArrowRight size={16} />
            </button>
          </div>
        ) : null}

        <div className="mt-6 flex items-center justify-between border-t border-white/[0.07] pt-4 text-[11px] text-slate-500">
          <span className="truncate pr-3">{displayName}</span>
          <button type="button" onClick={signOut} className="inline-flex shrink-0 items-center gap-1.5 font-semibold text-slate-400 hover:text-slate-200">
            <LogOut size={13} /> Sign out
          </button>
        </div>
      </section>
    </main>
  );
}
