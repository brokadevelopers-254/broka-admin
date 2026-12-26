"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { AlertTriangle, Check, Copy, KeyRound, MonitorSmartphone, RefreshCw, ShieldCheck, Users } from "lucide-react";

import { useAdminResource } from "@/hooks/use-admin-resource";
import { IdempotencyKeyLedger, operationFingerprint } from "@/lib/communications/idempotency";
import { formatDateTime } from "@/lib/format";
import { GovernanceRequestError, governanceRequest, needsReauth } from "@/lib/api/governance-client";
import type { AdminAuthStatus, AdminSession } from "@/lib/api/governance-schemas";
import { ResourceState, StatusBadge } from "@/components/ui/primitives";
import { AdministratorsPanel } from "./administrators-panel";
import { ApprovalsPanel } from "./approvals-panel";
import { DialogShell, FieldLabel, FormError, inputClass } from "./dialog-shell";
import { MassRestrictionsPanel } from "./mass-restrictions-panel";
import { PolicyPanel } from "./policy-panel";
import { ReauthDialog } from "./reauth-dialog";
import { RolesPanel } from "./roles-panel";
import type { Notify, RunAction } from "./run";

type Tab = "overview" | "approvals" | "administrators" | "roles" | "mass" | "policy";

type PendingAction = { action: () => Promise<unknown>; onSuccess: (result: unknown) => void; label: string };

export function SecurityCenter({ initialStatus, displayName, initialTab = "overview" }: { initialStatus: AdminAuthStatus; displayName: string; initialTab?: Tab }) {
  const queryClient = useQueryClient();
  const ledger = useRef(new IdempotencyKeyLedger());
  const parked = useRef<PendingAction | null>(null);

  const statusQuery = useAdminResource("adminAuthStatus");
  const status = statusQuery.data ?? initialStatus;
  const sessions = useAdminResource("adminAuthSessions");

  const canPromote = status.permissions.includes("can_promote_admin");
  const canViewAdmins = canPromote || status.permissions.includes("can_view_administrators");
  const canSecurityConfig = status.permissions.includes("can_manage_security_config");
  const canManageAccountStatus = status.permissions.includes("can_manage_account_status");

  const tabs: Array<{ id: Tab; label: string; visible: boolean }> = [
    { id: "overview", label: "My security", visible: true },
    { id: "approvals", label: "Approvals", visible: true },
    { id: "administrators", label: "Administrators", visible: canViewAdmins },
    { id: "roles", label: "Roles", visible: canViewAdmins },
    { id: "mass", label: "Mass restrictions", visible: canManageAccountStatus },
    { id: "policy", label: "Security policy", visible: canSecurityConfig || canPromote },
  ];
  const [tab, setTab] = useState<Tab>(tabs.some((item) => item.id === initialTab && item.visible) ? initialTab : "overview");
  const [notice, setNotice] = useState<{ message: string; tone: "success" | "danger" | "info" } | null>(null);
  const [reauthLabel, setReauthLabel] = useState<string | null>(null);

  const [codesOpen, setCodesOpen] = useState(false);
  const [codesPassword, setCodesPassword] = useState("");
  const [codesError, setCodesError] = useState("");
  const [newCodes, setNewCodes] = useState<string[]>([]);
  const [codesBusy, setCodesBusy] = useState(false);

  const [bootstrap, setBootstrap] = useState({ phone: "", password: "", token: "" });
  const [bootstrapBusy, setBootstrapBusy] = useState(false);
  const [bootstrapError, setBootstrapError] = useState("");

  const notify: Notify = useCallback((message, tone = "info") => setNotice({ message, tone }), []);

  useEffect(() => {
    if (!notice) return;
    const timer = window.setTimeout(() => setNotice(null), 6000);
    return () => window.clearTimeout(timer);
  }, [notice]);

  const run: RunAction = useCallback(async (action, onSuccess, label) => {
    try {
      const result = await action();
      onSuccess(result);
    } catch (error) {
      if (needsReauth(error)) {
        parked.current = { action: action as () => Promise<unknown>, onSuccess: onSuccess as (result: unknown) => void, label };
        setReauthLabel(label);
        return;
      }
      throw error;
    }
  }, []);

  function reauthenticated() {
    setReauthLabel(null);
    void queryClient.invalidateQueries({ queryKey: ["broka-admin", "adminAuthStatus"] });
    const action = parked.current;
    parked.current = null;
    if (!action) return;
    void (async () => {
      try {
        const result = await action.action();
        action.onSuccess(result);
      } catch (error) {
        notify(error instanceof Error ? error.message : "The action could not be completed after reauthentication.", "danger");
      }
    })();
  }

  async function revokeSession(session: AdminSession) {
    try {
      await run(
        () => governanceRequest(`admin/auth/sessions/${encodeURIComponent(session.id)}/revoke`, {}),
        () => {
          notify(`Session on ${session.device_label} was revoked.`, "success");
          void queryClient.invalidateQueries({ queryKey: ["broka-admin"] });
        },
        `Revoke session on ${session.device_label}`,
      );
    } catch (error) {
      notify(error instanceof GovernanceRequestError ? error.message : "The session could not be revoked.", "danger");
    }
  }

  async function regenerateCodes() {
    if (codesBusy) return;
    if (codesPassword.length === 0) return setCodesError("Enter your account password.");
    setCodesBusy(true);
    setCodesError("");
    const key = ledger.current.keyFor(operationFingerprint("mfa-recovery-codes", {}));
    try {
      await run(
        () => governanceRequest<{ recovery_codes: string[] }>("admin/auth/mfa/recovery-codes", { password: codesPassword }, { idempotencyKey: key }),
        (result) => {
          ledger.current.reset();
          setNewCodes(result.recovery_codes);
          setCodesPassword("");
          void queryClient.invalidateQueries({ queryKey: ["broka-admin"] });
        },
        "Regenerate recovery codes",
      );
    } catch (error) {
      setCodesError(error instanceof GovernanceRequestError ? error.message : "Recovery codes could not be regenerated.");
    } finally {
      setCodesBusy(false);
    }
  }

  async function submitBootstrap() {
    if (bootstrapBusy) return;
    if (bootstrap.phone.trim().length < 6 || !bootstrap.password || bootstrap.token.trim().length < 8) {
      return setBootstrapError("Enter the account phone, its password and the server-configured bootstrap token.");
    }
    setBootstrapBusy(true);
    setBootstrapError("");
    try {
      await run(
        () => governanceRequest("admin/auth/bootstrap", { phone: bootstrap.phone.trim(), password: bootstrap.password, bootstrap_token: bootstrap.token.trim() }),
        () => {
          setBootstrap({ phone: "", password: "", token: "" });
          notify("Super Administrator bootstrapped. Enroll MFA next.", "success");
          void queryClient.invalidateQueries({ queryKey: ["broka-admin"] });
        },
        "Bootstrap the initial Super Administrator",
      );
    } catch (error) {
      setBootstrapError(error instanceof GovernanceRequestError ? error.message : "Bootstrap could not be completed.");
    } finally {
      setBootstrapBusy(false);
    }
  }

  return (
    <div className="space-y-5">
      <section className="nx-panel nx-page-header relative overflow-hidden px-5 py-5">
        <p className="text-[10px] font-bold uppercase tracking-[0.2em] text-[#a895ff]">Control center</p>
        <h1 className="mt-2 font-display text-2xl font-semibold tracking-[-0.04em] text-white sm:text-3xl">Security &amp; governance</h1>
        <p className="mt-2 max-w-3xl text-sm leading-6 text-slate-400">
          Your MFA and sessions, the two-person approval queue, administrator roles and the server-owned security policy. Every change is audited and permissions are enforced by the API on every request.
        </p>
      </section>

      {notice ? (
        <div role="status" className={`flex items-start gap-2 rounded-xl border px-4 py-3 text-xs leading-5 ${notice.tone === "danger" ? "border-rose-400/25 bg-rose-400/[0.08] text-rose-100" : notice.tone === "success" ? "border-emerald-400/25 bg-emerald-400/[0.08] text-emerald-100" : "border-[#947bff]/30 bg-[#947bff]/[0.1] text-[#ded8ff]"}`}>
          {notice.tone === "success" ? <Check size={15} className="mt-0.5 shrink-0" /> : notice.tone === "danger" ? <AlertTriangle size={15} className="mt-0.5 shrink-0" /> : <ShieldCheck size={15} className="mt-0.5 shrink-0" />}
          <span className="min-w-0 flex-1">{notice.message}</span>
        </div>
      ) : null}

      {status.bootstrap_needed ? (
        <section className="nx-panel relative border border-amber-300/20 p-4">
          <div className="flex items-start gap-3">
            <div className="grid h-9 w-9 shrink-0 place-items-center rounded-lg border border-amber-300/25 bg-amber-300/10 text-amber-200"><ShieldCheck size={16} /></div>
            <div className="min-w-0 flex-1">
              <h2 className="text-sm font-semibold text-slate-100">No Super Administrator exists yet</h2>
              <p className="mt-1 max-w-2xl text-xs leading-5 text-slate-400">
                Complete the controlled one-time bootstrap to grant this account the Super Administrator role. It closes permanently once any Super Administrator exists and requires the server-configured bootstrap token.
              </p>
              <div className="mt-3 grid gap-3 sm:grid-cols-3">
                <label className="block"><FieldLabel>Account phone</FieldLabel><input value={bootstrap.phone} onChange={(event) => setBootstrap((current) => ({ ...current, phone: event.target.value }))} inputMode="tel" autoComplete="tel" className={inputClass} placeholder="+2547…" /></label>
                <label className="block"><FieldLabel>Account password</FieldLabel><input value={bootstrap.password} onChange={(event) => setBootstrap((current) => ({ ...current, password: event.target.value }))} type="password" autoComplete="current-password" className={inputClass} /></label>
                <label className="block"><FieldLabel>Bootstrap token</FieldLabel><input value={bootstrap.token} onChange={(event) => setBootstrap((current) => ({ ...current, token: event.target.value }))} type="password" autoComplete="off" className={inputClass} /></label>
              </div>
              <FormError message={bootstrapError} />
              <div className="mt-3">
                <button type="button" disabled={bootstrapBusy} onClick={submitBootstrap} className="glint deck-button h-9 px-4 text-xs font-bold disabled:cursor-wait disabled:opacity-70">
                  {bootstrapBusy ? "Bootstrapping…" : "Complete bootstrap"}
                </button>
              </div>
            </div>
          </div>
        </section>
      ) : null}

      <div className="flex flex-wrap gap-1.5 border-b border-white/[0.07] pb-3" role="tablist" aria-label="Security sections">
        {tabs.filter((item) => item.visible).map((item) => (
          <button
            key={item.id}
            type="button"
            role="tab"
            aria-selected={tab === item.id}
            onClick={() => setTab(item.id)}
            className={`rounded-lg border px-3 py-1.5 text-xs font-semibold transition ${tab === item.id ? "border-[#8b75ff]/50 bg-[#8b75ff]/15 text-[#ded8ff]" : "border-white/10 text-slate-400 hover:border-white/25"}`}
          >
            {item.label}
          </button>
        ))}
      </div>

      {tab === "overview" ? (
        <div className="space-y-5">
          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
            <div className="nx-panel relative p-4">
              <p className="flex items-center gap-1.5 text-[10px] font-bold uppercase tracking-[0.14em] text-slate-500"><KeyRound size={12} /> Multi-factor</p>
              <p className="mt-2 text-sm font-semibold text-slate-100">{status.mfa_enabled ? "Authenticator enrolled" : "Not enrolled"}</p>
              <p className="mt-1 text-[11px] text-slate-500">{status.mfa_status === "verified" ? "This session is verified." : "This session still needs a code."}{status.mfa_enrolled_at ? ` Enrolled ${formatDateTime(status.mfa_enrolled_at)}.` : ""}</p>
            </div>
            <div className="nx-panel relative p-4">
              <p className="text-[10px] font-bold uppercase tracking-[0.14em] text-slate-500">Recovery codes</p>
              <p className="mt-2 text-sm font-semibold text-slate-100">{status.recovery_codes_remaining} remaining</p>
              <p className="mt-1 text-[11px] text-slate-500">Each code works once when the authenticator is unavailable.</p>
            </div>
            <div className="nx-panel relative p-4">
              <p className="text-[10px] font-bold uppercase tracking-[0.14em] text-slate-500">Step-up confirmation</p>
              <p className="mt-2 text-sm font-semibold text-slate-100">{status.reauthenticated ? "Fresh" : "Not fresh"}</p>
              <p className="mt-1 text-[11px] text-slate-500">{status.reauth_expires_at ? `Valid until ${formatDateTime(status.reauth_expires_at)}.` : "Sensitive actions will ask for your password and a code."}</p>
            </div>
            <div className="nx-panel relative p-4">
              <p className="text-[10px] font-bold uppercase tracking-[0.14em] text-slate-500">Session</p>
              <p className="mt-2 text-sm font-semibold text-slate-100">{displayName}</p>
              <p className="mt-1 text-[11px] text-slate-500">Idle timeout {Math.round(status.idle_timeout_seconds / 60)} min{status.session_idle_expires_at ? ` · expires ${formatDateTime(status.session_idle_expires_at)}` : ""}</p>
            </div>
          </div>

          <div className="grid gap-4 lg:grid-cols-[minmax(0,1fr)_minmax(0,1.2fr)]">
            <section className="nx-panel relative p-4">
              <h2 className="text-sm font-semibold text-slate-100">Your access</h2>
              <div className="mt-3 space-y-3">
                <div>
                  <p className="text-[10px] font-bold uppercase tracking-[0.14em] text-slate-500">Roles</p>
                  <div className="mt-1.5 flex flex-wrap gap-1.5">
                    {status.roles.length === 0 ? <span className="text-[11px] text-amber-200/80">No roles assigned — this account has no capabilities.</span> : status.roles.map((role) => (
                      <span key={role} className="rounded-full border border-[#8b75ff]/25 bg-[#8b75ff]/10 px-2 py-0.5 text-[10.5px] font-semibold text-[#ded8ff]">{role}</span>
                    ))}
                  </div>
                </div>
                <div>
                  <p className="text-[10px] font-bold uppercase tracking-[0.14em] text-slate-500">Effective permissions ({status.permissions.length})</p>
                  <div className="mt-1.5 flex max-h-32 flex-wrap gap-1 overflow-y-auto">
                    {status.permissions.map((permission) => (
                      <code key={permission} className="rounded bg-white/[0.05] px-1.5 py-0.5 text-[10px] text-slate-400">{permission}</code>
                    ))}
                  </div>
                </div>
                <div className="flex flex-wrap items-center gap-2 border-t border-white/[0.07] pt-3">
                  <button type="button" onClick={() => { setCodesOpen(true); setNewCodes([]); setCodesError(""); setCodesPassword(""); }} className="inline-flex items-center gap-1.5 rounded-lg border border-white/10 px-3 py-2 text-[11px] font-semibold text-slate-300 hover:border-white/25">
                    <RefreshCw size={13} /> Generate new recovery codes
                  </button>
                  <span className="text-[10.5px] text-slate-500">Invalidates all previous codes.</span>
                </div>
              </div>
            </section>

            <section className="nx-panel relative p-4">
              <h2 className="flex items-center gap-2 text-sm font-semibold text-slate-100"><MonitorSmartphone size={15} /> Your sessions</h2>
              <p className="mt-1 text-xs leading-5 text-slate-500">Devices signed in to this administrator account. Revoking a session signs that device out immediately.</p>
              <div className="mt-3">
                {sessions.isLoading ? <ResourceState state="loading" message="Loading sessions" /> : sessions.isError ? <ResourceState state="error" message={sessions.error instanceof Error ? sessions.error.message : "Unable to load sessions."} /> : (
                  <ul className="space-y-2">
                    {(sessions.data?.items ?? []).map((session) => (
                      <li key={session.id} className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-white/[0.06] px-3 py-2">
                        <div className="min-w-0">
                          <p className="flex flex-wrap items-center gap-2 text-xs font-semibold text-slate-200">
                            {session.device_label}
                            {session.is_current ? <StatusBadge tone="info">This device</StatusBadge> : null}
                            <StatusBadge tone={session.status === "active" ? "success" : "neutral"}>{session.status}</StatusBadge>
                          </p>
                          <p className="mt-0.5 text-[10.5px] text-slate-500">
                            {session.ip_address ?? "IP unknown"} · started {session.started_at ? formatDateTime(session.started_at) : "—"} · last active {session.last_active_at ? formatDateTime(session.last_active_at) : "—"}
                          </p>
                        </div>
                        {session.status === "active" && !session.is_current ? (
                          <button type="button" onClick={() => revokeSession(session)} className="shrink-0 rounded-lg border border-rose-400/20 bg-rose-400/[0.06] px-3 py-1.5 text-[11px] font-semibold text-rose-200 hover:border-rose-300/40">
                            Revoke
                          </button>
                        ) : null}
                      </li>
                    ))}
                  </ul>
                )}
              </div>
            </section>
          </div>
        </div>
      ) : null}

      {tab === "approvals" ? <ApprovalsPanel currentUserId={status.user_id} canManageGovernance={canPromote} run={run} notify={notify} /> : null}
      {tab === "administrators" && canViewAdmins ? <AdministratorsPanel currentUserId={status.user_id} canManage={canPromote} run={run} notify={notify} /> : null}
      {tab === "roles" && canViewAdmins ? <RolesPanel canManage={canPromote} run={run} notify={notify} /> : null}
      {tab === "mass" && canManageAccountStatus ? <MassRestrictionsPanel run={run} notify={notify} /> : null}
      {tab === "policy" && (canSecurityConfig || canPromote) ? <PolicyPanel canManage={canSecurityConfig} run={run} notify={notify} /> : null}

      <ReauthDialog open={reauthLabel !== null} actionLabel={reauthLabel ?? ""} onClose={() => { setReauthLabel(null); parked.current = null; }} onReauthenticated={reauthenticated} />

      {codesOpen ? (
        <DialogShell
          title={newCodes.length > 0 ? "New recovery codes" : "Generate new recovery codes"}
          subtitle={newCodes.length > 0 ? "These codes are shown once. Save them now; previous codes no longer work." : "All existing recovery codes stop working as soon as the new set is generated."}
          onClose={() => { setCodesOpen(false); setNewCodes([]); setCodesPassword(""); setCodesError(""); }}
        >
          {newCodes.length === 0 ? (
            <>
              <label className="block">
                <FieldLabel>Account password</FieldLabel>
                <input value={codesPassword} onChange={(event) => setCodesPassword(event.target.value)} type="password" autoComplete="current-password" className={inputClass} />
              </label>
              <FormError message={codesError} />
              <div className="mt-4 flex justify-end gap-2">
                <button type="button" onClick={() => setCodesOpen(false)} className="rounded-lg border border-white/10 px-3 py-2 text-xs font-semibold text-slate-300 hover:border-white/25">Cancel</button>
                <button type="button" disabled={codesBusy} onClick={regenerateCodes} className="glint deck-button h-9 px-4 text-xs font-bold disabled:cursor-wait disabled:opacity-70">
                  {codesBusy ? "Generating…" : "Generate codes"}
                </button>
              </div>
            </>
          ) : (
            <>
              <div className="nx-inset rounded-xl p-3">
                <div className="grid grid-cols-2 gap-2">
                  {newCodes.map((recoveryCode) => (
                    <code key={recoveryCode} className="rounded-lg bg-black/30 px-3 py-2 text-center font-mono text-[13px] tracking-[0.08em] text-slate-100">{recoveryCode}</code>
                  ))}
                </div>
                <button type="button" onClick={() => void navigator.clipboard.writeText(newCodes.join("\n")).catch(() => undefined)} className="mt-3 inline-flex items-center gap-1.5 text-[11px] font-semibold text-[#9d8cff] hover:underline">
                  <Copy size={13} /> Copy all codes
                </button>
              </div>
              <div className="mt-4 flex justify-end">
                <button type="button" onClick={() => { setCodesOpen(false); setNewCodes([]); }} className="glint deck-button h-9 px-4 text-xs font-bold">I have saved them</button>
              </div>
            </>
          )}
        </DialogShell>
      ) : null}

      <p className="flex items-start gap-2 text-[11px] leading-5 text-slate-500">
        <Users size={13} className="mt-0.5 shrink-0" />
        Administrators must complete MFA before any administration tool responds. Roles, approvals and policy changes are recorded in the append-only audit log with the initiating and approving administrator.
      </p>
    </div>
  );
}
