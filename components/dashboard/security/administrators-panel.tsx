"use client";

import { useMemo, useRef, useState } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { KeyRound, LogOut, Search, ShieldCheck, Users } from "lucide-react";

import { useAdminResource } from "@/hooks/use-admin-resource";
import { IdempotencyKeyLedger, operationFingerprint } from "@/lib/communications/idempotency";
import { GovernanceRequestError, governanceRequest, isApprovalPending } from "@/lib/api/governance-client";
import type { GovernanceAdministrator } from "@/lib/api/governance-schemas";
import { ResourceState, StatusBadge } from "@/components/ui/primitives";
import { DialogShell, FieldLabel, FormError, inputClass } from "./dialog-shell";
import type { Notify, RunAction } from "./run";

type Panel = "roles" | "permissions" | "sessions";

export function AdministratorsPanel({
  currentUserId,
  canManage,
  run,
  notify,
}: {
  currentUserId: string;
  canManage: boolean;
  run: RunAction;
  notify: Notify;
}) {
  const queryClient = useQueryClient();
  const ledger = useRef(new IdempotencyKeyLedger());
  const [search, setSearch] = useState("");
  const params = useMemo(() => new URLSearchParams({ limit: "100", ...(search.trim() ? { search: search.trim() } : {}) }), [search]);
  const administrators = useAdminResource("governanceAdministrators", params);
  const roles = useAdminResource("governanceRoles", undefined, canManage);
  const catalog = useAdminResource("governancePermissionsCatalog", undefined, canManage);

  const [target, setTarget] = useState<{ admin: GovernanceAdministrator; panel: Panel } | null>(null);
  const [selectedRoles, setSelectedRoles] = useState<Set<string>>(new Set());
  const [selectedPermissions, setSelectedPermissions] = useState<Set<string>>(new Set());
  const [permissionFilter, setPermissionFilter] = useState("");
  const [reason, setReason] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  function open(admin: GovernanceAdministrator, panel: Panel) {
    setTarget({ admin, panel });
    setSelectedRoles(new Set(admin.roles.map((role) => role.id)));
    setSelectedPermissions(new Set(admin.direct_permissions));
    setPermissionFilter("");
    setReason("");
    setError("");
  }

  async function submit() {
    if (!target || busy) return;
    const trimmed = reason.trim();
    if (trimmed.length < 3) {
      setError("A written reason (at least 3 characters) is required.");
      return;
    }
    if (target.panel === "roles" && selectedRoles.size === 0) {
      setError("Select at least one role, or remove administrator access from the user profile.");
      return;
    }
    setBusy(true);
    setError("");
    const { admin, panel } = target;
    const path =
      panel === "roles"
        ? `admin/governance/users/${encodeURIComponent(admin.user_id)}/roles`
        : panel === "permissions"
          ? `admin/governance/users/${encodeURIComponent(admin.user_id)}/permissions`
          : `admin/governance/users/${encodeURIComponent(admin.user_id)}/revoke-sessions`;
    const body =
      panel === "roles"
        ? { role_ids: [...selectedRoles].sort(), reason: trimmed }
        : panel === "permissions"
          ? { permissions: [...selectedPermissions].sort(), mode: "set", reason: trimmed }
          : { reason: trimmed };
    const key = ledger.current.keyFor(operationFingerprint(`${panel}:${admin.user_id}`, body));
    try {
      await run(
        () => governanceRequest<Record<string, unknown>>(path, body, { idempotencyKey: key }),
        (result) => {
          ledger.current.reset();
          if (panel === "sessions") {
            notify(`${admin.name}: ${String(result.ended_sessions ?? 0)} active session(s) revoked.`, "success");
          } else {
            notify(
              isApprovalPending(result)
                ? `${panel === "roles" ? "Role assignment" : "Direct permission change"} submitted for approval by a second administrator.`
                : "Administrator permissions updated.",
              "success",
            );
          }
          setTarget(null);
          void queryClient.invalidateQueries({ queryKey: ["broka-admin"] });
        },
        panel === "roles" ? `Assign roles to ${admin.name}` : panel === "permissions" ? `Change direct permissions for ${admin.name}` : `Revoke sessions for ${admin.name}`,
      );
    } catch (caught) {
      setError(caught instanceof GovernanceRequestError ? caught.message : "The change could not be submitted.");
    } finally {
      setBusy(false);
    }
  }

  const permissions = catalog.data?.permissions ?? [];
  const visiblePermissions = useMemo(() => {
    const term = permissionFilter.trim().toLowerCase();
    if (!term) return permissions;
    return permissions.filter((option) => option.value.includes(term) || option.name.toLowerCase().includes(term));
  }, [permissionFilter, permissions]);

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h2 className="text-sm font-semibold text-slate-100">Administrators</h2>
          <p className="mt-1 max-w-2xl text-xs leading-5 text-slate-500">
            Who can enter the control centre, what each account may do, and whether its second factor is enrolled. Changes require approval by a second administrator.
          </p>
        </div>
        <div className="relative w-full max-w-xs">
          <Search size={14} className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-slate-500" />
          <input
            value={search}
            onChange={(event) => setSearch(event.target.value)}
            placeholder="Search name, phone or email"
            aria-label="Search administrators"
            className={`${inputClass} h-9 pl-9`}
          />
        </div>
      </div>

      {administrators.isLoading ? (
        <ResourceState state="loading" message="Loading administrators" />
      ) : administrators.isError ? (
        <ResourceState state="error" message={administrators.error instanceof Error ? administrators.error.message : "Unable to load administrators."} />
      ) : !administrators.data || administrators.data.items.length === 0 ? (
        <ResourceState state="empty" message="No administrator matches that search." />
      ) : (
        <ul className="space-y-3">
          {(administrators.data?.items ?? []).map((admin) => (
            <li key={admin.user_id} className="nx-panel relative p-4">
              <div className="flex flex-wrap items-start justify-between gap-3">
                <div className="min-w-0">
                  <div className="flex flex-wrap items-center gap-2">
                    <p className="text-sm font-semibold text-slate-100">{admin.name}</p>
                    {admin.user_id === currentUserId ? <StatusBadge tone="info">You</StatusBadge> : null}
                    <StatusBadge tone={admin.mfa_enabled ? "success" : "danger"}>{admin.mfa_enabled ? "MFA enrolled" : "MFA not enrolled"}</StatusBadge>
                  </div>
                  <p className="mt-1 text-[11px] text-slate-500">{admin.phone ?? admin.email ?? admin.user_id}</p>
                  <div className="mt-2 flex flex-wrap gap-1.5">
                    {admin.roles.length === 0 ? <span className="text-[11px] text-amber-200/80">No roles — this administrator can do nothing.</span> : null}
                    {admin.roles.map((role) => (
                      <span key={role.id} className="rounded-full border border-[#8b75ff]/25 bg-[#8b75ff]/10 px-2 py-0.5 text-[10.5px] font-semibold text-[#ded8ff]">{role.name}</span>
                    ))}
                  </div>
                  {admin.direct_permissions.length > 0 ? (
                    <p className="mt-2 text-[11px] text-slate-500">+{admin.direct_permissions.length} direct permission(s): {admin.direct_permissions.slice(0, 4).join(", ")}{admin.direct_permissions.length > 4 ? "…" : ""}</p>
                  ) : null}
                </div>
                {canManage ? (
                  <div className="flex flex-wrap gap-2">
                    <button type="button" onClick={() => open(admin, "roles")} className="inline-flex items-center gap-1.5 rounded-lg border border-white/10 px-3 py-1.5 text-[11px] font-semibold text-slate-300 hover:border-white/25">
                      <ShieldCheck size={13} /> Roles
                    </button>
                    <button type="button" onClick={() => open(admin, "permissions")} className="inline-flex items-center gap-1.5 rounded-lg border border-white/10 px-3 py-1.5 text-[11px] font-semibold text-slate-300 hover:border-white/25">
                      <KeyRound size={13} /> Direct permissions
                    </button>
                    <button type="button" onClick={() => open(admin, "sessions")} className="inline-flex items-center gap-1.5 rounded-lg border border-rose-400/20 bg-rose-400/[0.06] px-3 py-1.5 text-[11px] font-semibold text-rose-200 hover:border-rose-300/40">
                      <LogOut size={13} /> Revoke sessions
                    </button>
                  </div>
                ) : null}
              </div>
            </li>
          ))}
        </ul>
      )}

      {target ? (
        <DialogShell
          wide={target.panel !== "sessions"}
          title={
            target.panel === "roles"
              ? `Roles for ${target.admin.name}`
              : target.panel === "permissions"
                ? `Direct permissions for ${target.admin.name}`
                : `Revoke sessions for ${target.admin.name}`
          }
          subtitle={
            target.panel === "sessions"
              ? "Every open session for this administrator ends immediately and its refresh tokens are revoked."
              : "The change is staged for two-person approval. Existing sessions pick up new permissions on their next request."
          }
          onClose={() => setTarget(null)}
        >
          {target.panel === "roles" ? (
            <div className="space-y-2">
              {roles.isLoading ? <p className="text-xs text-slate-500">Loading roles…</p> : null}
              {(roles.data?.items ?? []).filter((role) => role.is_active).map((role) => (
                <label key={role.id} className="flex cursor-pointer items-start gap-2 rounded-lg border border-white/[0.06] p-3 hover:border-white/15">
                  <input
                    type="checkbox"
                    checked={selectedRoles.has(role.id)}
                    onChange={(event) => {
                      const next = new Set(selectedRoles);
                      if (event.target.checked) next.add(role.id);
                      else next.delete(role.id);
                      setSelectedRoles(next);
                    }}
                    className="mt-0.5 h-3.5 w-3.5 accent-[#8b75ff]"
                  />
                  <span className="min-w-0">
                    <span className="flex flex-wrap items-center gap-2 text-xs font-semibold text-slate-100">{role.name}{role.is_system ? <span className="text-[10px] font-normal text-slate-500">system</span> : null}</span>
                    <span className="mt-0.5 block text-[11px] leading-5 text-slate-400">{role.description ?? `${role.permissions.length} permissions`}</span>
                  </span>
                </label>
              ))}
            </div>
          ) : null}

          {target.panel === "permissions" ? (
            <div className="nx-inset rounded-xl p-3">
              <div className="relative">
                <Search size={14} className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-slate-500" />
                <input value={permissionFilter} onChange={(event) => setPermissionFilter(event.target.value)} placeholder="Filter permissions" aria-label="Filter permissions" className={`${inputClass} h-9 pl-9`} />
              </div>
              <p className="mt-2 text-[11px] text-slate-500">{selectedPermissions.size} selected · these replace the account's current direct grants</p>
              <div className="mt-2 grid max-h-64 gap-1 overflow-y-auto pr-1 sm:grid-cols-2">
                {visiblePermissions.map((option) => (
                  <label key={option.value} className="flex cursor-pointer items-start gap-2 rounded-lg px-2 py-1.5 text-[11.5px] leading-4 hover:bg-white/[0.04]">
                    <input
                      type="checkbox"
                      checked={selectedPermissions.has(option.value)}
                      onChange={(event) => {
                        const next = new Set(selectedPermissions);
                        if (event.target.checked) next.add(option.value);
                        else next.delete(option.value);
                        setSelectedPermissions(next);
                      }}
                      className="mt-0.5 h-3.5 w-3.5 accent-[#8b75ff]"
                    />
                    <span className="min-w-0">
                      <span className="block text-slate-200">{option.name}</span>
                      <code className="block truncate text-[10px] text-slate-500">{option.value}</code>
                    </span>
                  </label>
                ))}
              </div>
            </div>
          ) : null}

          {target.panel === "sessions" ? (
            <p className="flex items-start gap-2 rounded-lg border border-amber-300/15 bg-amber-300/[0.05] p-3 text-[11px] leading-5 text-amber-200/90">
              <Users size={14} className="mt-0.5 shrink-0" /> The administrator will be signed out of every device and must sign in again (including MFA).
            </p>
          ) : null}

          <label className="mt-3 block">
            <FieldLabel>Reason (required)</FieldLabel>
            <textarea value={reason} onChange={(event) => setReason(event.target.value)} rows={2} maxLength={500} className={`${inputClass} h-auto py-2`} placeholder="Recorded in the immutable audit trail" />
          </label>
          <FormError message={error} />
          <div className="mt-5 flex justify-end gap-2">
            <button type="button" onClick={() => setTarget(null)} className="rounded-lg border border-white/10 px-3 py-2 text-xs font-semibold text-slate-300 hover:border-white/25">Cancel</button>
            <button type="button" disabled={busy} onClick={submit} className="glint deck-button h-9 px-4 text-xs font-bold disabled:cursor-wait disabled:opacity-70">
              {busy ? "Submitting…" : target.panel === "sessions" ? "Revoke sessions" : "Submit for approval"}
            </button>
          </div>
        </DialogShell>
      ) : null}
    </div>
  );
}
