"use client";

import { useMemo, useRef, useState } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { Lock, Plus, Search, ShieldCheck } from "lucide-react";

import { useAdminResource } from "@/hooks/use-admin-resource";
import { IdempotencyKeyLedger, operationFingerprint } from "@/lib/communications/idempotency";
import { GovernanceRequestError, governanceRequest, isApprovalPending } from "@/lib/api/governance-client";
import type { GovernanceRole } from "@/lib/api/governance-schemas";
import { ResourceState, StatusBadge } from "@/components/ui/primitives";
import { DialogShell, FieldLabel, FormError, inputClass } from "./dialog-shell";
import type { Notify, RunAction } from "./run";

type PermissionOption = { value: string; name: string };

function slugify(value: string) {
  return value.trim().toLowerCase().replace(/[^a-z0-9]+/g, "_").replace(/^_+|_+$/g, "").slice(0, 64);
}

function PermissionPicker({
  options,
  selected,
  onChange,
}: {
  options: PermissionOption[];
  selected: Set<string>;
  onChange: (next: Set<string>) => void;
}) {
  const [filter, setFilter] = useState("");
  const visible = useMemo(() => {
    const term = filter.trim().toLowerCase();
    if (!term) return options;
    return options.filter((option) => option.value.includes(term) || option.name.toLowerCase().includes(term));
  }, [filter, options]);

  function toggle(value: string) {
    const next = new Set(selected);
    if (next.has(value)) next.delete(value);
    else next.add(value);
    onChange(next);
  }

  return (
    <div className="nx-inset rounded-xl p-3">
      <div className="relative">
        <Search size={14} className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-slate-500" />
        <input
          value={filter}
          onChange={(event) => setFilter(event.target.value)}
          placeholder="Filter permissions"
          aria-label="Filter permissions"
          className={`${inputClass} h-9 pl-9`}
        />
      </div>
      <p className="mt-2 text-[11px] text-slate-500">{selected.size} selected · {visible.length} shown</p>
      <div className="mt-2 grid max-h-64 gap-1 overflow-y-auto pr-1 sm:grid-cols-2">
        {visible.map((option) => (
          <label key={option.value} className="flex cursor-pointer items-start gap-2 rounded-lg px-2 py-1.5 text-[11.5px] leading-4 hover:bg-white/[0.04]">
            <input
              type="checkbox"
              checked={selected.has(option.value)}
              onChange={() => toggle(option.value)}
              className="mt-0.5 h-3.5 w-3.5 accent-[#8b75ff]"
            />
            <span className="min-w-0">
              <span className="block text-slate-200">{option.name}</span>
              <code className="block truncate text-[10px] text-slate-500">{option.value}</code>
            </span>
          </label>
        ))}
        {visible.length === 0 ? <p className="col-span-full py-3 text-center text-[11px] text-slate-500">No permission matches that filter.</p> : null}
      </div>
    </div>
  );
}

export function RolesPanel({
  canManage,
  run,
  notify,
}: {
  canManage: boolean;
  run: RunAction;
  notify: Notify;
}) {
  const queryClient = useQueryClient();
  const ledger = useRef(new IdempotencyKeyLedger());
  const roles = useAdminResource("governanceRoles");
  const catalog = useAdminResource("governancePermissionsCatalog");
  const [editing, setEditing] = useState<GovernanceRole | "new" | null>(null);
  const [name, setName] = useState("");
  const [slug, setSlug] = useState("");
  const [description, setDescription] = useState("");
  const [isActive, setIsActive] = useState(true);
  const [permissions, setPermissions] = useState<Set<string>>(new Set());
  const [reason, setReason] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  const options = catalog.data?.permissions ?? [];

  function open(role: GovernanceRole | "new") {
    setEditing(role);
    setError("");
    setReason("");
    if (role === "new") {
      setName("");
      setSlug("");
      setDescription("");
      setIsActive(true);
      setPermissions(new Set());
    } else {
      setName(role.name);
      setSlug(role.slug);
      setDescription(role.description ?? "");
      setIsActive(role.is_active);
      setPermissions(new Set(role.permissions));
    }
  }

  async function save() {
    if (!editing || busy) return;
    const trimmedReason = reason.trim();
    if (name.trim().length === 0) return setError("A role name is required.");
    if (editing === "new" && !/^[a-z][a-z0-9_]{2,63}$/.test(slugify(slug || name))) {
      return setError("The slug must be 3-64 lowercase letters, digits or underscores and start with a letter.");
    }
    if (trimmedReason.length < 3) return setError("A written reason (at least 3 characters) is required.");
    setBusy(true);
    setError("");
    const payload = {
      ...(editing === "new" ? { slug: slugify(slug || name) } : { role_id: editing.id, slug: editing.slug }),
      name: name.trim(),
      description: description.trim() || null,
      permissions: [...permissions].sort(),
      is_active: isActive,
      reason: trimmedReason,
    };
    const key = ledger.current.keyFor(operationFingerprint(`role-save:${editing === "new" ? "new" : editing.id}`, payload));
    try {
      await run(
        () => governanceRequest("admin/governance/roles", payload, { idempotencyKey: key }),
        (result) => {
          ledger.current.reset();
          notify(
            isApprovalPending(result)
              ? "Role change submitted for approval by a second administrator."
              : "Role saved.",
            "success",
          );
          setEditing(null);
          void queryClient.invalidateQueries({ queryKey: ["broka-admin"] });
        },
        `Save role ${payload.name}`,
      );
    } catch (caught) {
      setError(caught instanceof GovernanceRequestError ? caught.message : "The role could not be saved.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h2 className="text-sm font-semibold text-slate-100">Roles and permissions</h2>
          <p className="mt-1 max-w-2xl text-xs leading-5 text-slate-500">
            Each role carries an explicit permission set. Changes are staged for two-person approval and take effect on the next request from any worker.
          </p>
        </div>
        {canManage ? (
          <button type="button" onClick={() => open("new")} className="glint deck-button h-9 px-3 text-xs font-bold">
            <Plus size={14} /> New role
          </button>
        ) : null}
      </div>

      {roles.isLoading ? (
        <ResourceState state="loading" message="Loading administrator roles" />
      ) : roles.isError ? (
        <ResourceState state="error" message={roles.error instanceof Error ? roles.error.message : "Unable to load roles."} />
      ) : (
        <ul className="grid gap-3 md:grid-cols-2">
          {(roles.data?.items ?? []).map((role) => (
            <li key={role.id} className="nx-panel relative p-4">
              <div className="flex items-start justify-between gap-3">
                <div className="min-w-0">
                  <div className="flex flex-wrap items-center gap-2">
                    <p className="text-sm font-semibold text-slate-100">{role.name}</p>
                    {role.is_system ? <StatusBadge tone="info"><Lock size={10} /> System</StatusBadge> : null}
                    {!role.is_active ? <StatusBadge tone="warning">Inactive</StatusBadge> : null}
                  </div>
                  <code className="mt-0.5 block text-[10.5px] text-slate-500">{role.slug}</code>
                  {role.description ? <p className="mt-2 text-xs leading-5 text-slate-400">{role.description}</p> : null}
                </div>
                {canManage ? (
                  <button type="button" onClick={() => open(role)} className="shrink-0 rounded-lg border border-white/10 px-3 py-1.5 text-[11px] font-semibold text-slate-300 hover:border-white/25">
                    Edit
                  </button>
                ) : null}
              </div>
              <p className="mt-3 text-[11px] text-slate-500">{role.permissions.length} permissions{typeof role.assigned_count === "number" ? ` · ${role.assigned_count} administrators` : ""}</p>
              <div className="mt-2 flex flex-wrap gap-1">
                {role.permissions.slice(0, 8).map((permission) => (
                  <code key={permission} className="rounded bg-white/[0.05] px-1.5 py-0.5 text-[10px] text-slate-400">{permission}</code>
                ))}
                {role.permissions.length > 8 ? <span className="px-1 py-0.5 text-[10px] text-slate-500">+{role.permissions.length - 8} more</span> : null}
              </div>
            </li>
          ))}
        </ul>
      )}

      {editing ? (
        <DialogShell
          wide
          title={editing === "new" ? "Create administrator role" : `Edit ${editing.name}`}
          subtitle="Saving stages an approval request. The role changes only after a second authorised administrator approves it."
          onClose={() => setEditing(null)}
        >
          <div className="grid gap-3 sm:grid-cols-2">
            <label className="block">
              <FieldLabel>Name</FieldLabel>
              <input value={name} onChange={(event) => setName(event.target.value)} maxLength={120} className={inputClass} placeholder="e.g. Support Lead" />
            </label>
            <label className="block">
              <FieldLabel>Slug</FieldLabel>
              <input
                value={slug}
                onChange={(event) => setSlug(event.target.value)}
                maxLength={64}
                disabled={editing !== "new"}
                className={`${inputClass} disabled:opacity-60`}
                placeholder="support_lead"
              />
            </label>
            <label className="block sm:col-span-2">
              <FieldLabel>Description</FieldLabel>
              <input value={description} onChange={(event) => setDescription(event.target.value)} maxLength={500} className={inputClass} placeholder="What this role is for" />
            </label>
          </div>
          {editing !== "new" && editing.slug === "super_admin" ? (
            <p className="mt-3 flex items-start gap-2 rounded-lg border border-amber-300/15 bg-amber-300/[0.05] p-2.5 text-[11px] leading-5 text-amber-200/90">
              <ShieldCheck size={14} className="mt-0.5 shrink-0" /> Super Administrator always holds the complete permission set; individual permissions cannot be removed from it.
            </p>
          ) : null}
          <div className="mt-3">
            <FieldLabel>Permissions</FieldLabel>
            <PermissionPicker options={options} selected={permissions} onChange={setPermissions} />
          </div>
          <label className="mt-3 flex items-center gap-2 text-xs text-slate-300">
            <input type="checkbox" checked={isActive} onChange={(event) => setIsActive(event.target.checked)} className="h-3.5 w-3.5 accent-[#8b75ff]" />
            Role is active (inactive roles grant no permissions)
          </label>
          <label className="mt-3 block">
            <FieldLabel>Reason for this change (required)</FieldLabel>
            <textarea value={reason} onChange={(event) => setReason(event.target.value)} rows={2} maxLength={500} className={`${inputClass} h-auto py-2`} placeholder="Recorded in the immutable audit trail" />
          </label>
          <FormError message={error} />
          <div className="mt-5 flex justify-end gap-2">
            <button type="button" onClick={() => setEditing(null)} className="rounded-lg border border-white/10 px-3 py-2 text-xs font-semibold text-slate-300 hover:border-white/25">Cancel</button>
            <button type="button" disabled={busy} onClick={save} className="glint deck-button h-9 px-4 text-xs font-bold disabled:cursor-wait disabled:opacity-70">
              {busy ? "Submitting…" : "Submit for approval"}
            </button>
          </div>
        </DialogShell>
      ) : null}
    </div>
  );
}
