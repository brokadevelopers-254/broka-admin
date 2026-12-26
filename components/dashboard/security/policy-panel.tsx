"use client";

import { useEffect, useRef, useState } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { ShieldCheck } from "lucide-react";

import { useAdminResource } from "@/hooks/use-admin-resource";
import { IdempotencyKeyLedger, operationFingerprint } from "@/lib/communications/idempotency";
import { formatDateTime } from "@/lib/format";
import { GovernanceRequestError, governanceRequest, isApprovalPending } from "@/lib/api/governance-client";
import { ResourceState } from "@/components/ui/primitives";
import { FieldLabel, FormError, inputClass } from "./dialog-shell";
import type { Notify, RunAction } from "./run";

const FIELDS = [
  { key: "idle_timeout_seconds", label: "Idle timeout", hint: "Seconds without activity before the session ends (max 86400)." },
  { key: "reauth_window_seconds", label: "Step-up window", hint: "Seconds a fresh password + code confirmation stays valid for sensitive actions (max 7200)." },
  { key: "session_mfa_max_age_seconds", label: "Session MFA age", hint: "Seconds a session may run before MFA must be confirmed again (max 259200)." },
  { key: "two_person_broadcast_threshold", label: "Two-person broadcast threshold", hint: "Audience size at or above which a broadcast needs approval (max 1000000)." },
  { key: "approval_ttl_seconds", label: "Approval window", hint: "Seconds an approval request stays pending before it expires (max 86400)." },
] as const;

type FieldKey = (typeof FIELDS)[number]["key"];

export function PolicyPanel({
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
  const settings = useAdminResource("governanceSecuritySettings");
  const [values, setValues] = useState<Record<FieldKey, string>>({
    idle_timeout_seconds: "",
    reauth_window_seconds: "",
    session_mfa_max_age_seconds: "",
    two_person_broadcast_threshold: "",
    approval_ttl_seconds: "",
  });
  const [reason, setReason] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  useEffect(() => {
    if (!settings.data) return;
    setValues({
      idle_timeout_seconds: String(settings.data.settings.idle_timeout_seconds),
      reauth_window_seconds: String(settings.data.settings.reauth_window_seconds),
      session_mfa_max_age_seconds: String(settings.data.settings.session_mfa_max_age_seconds),
      two_person_broadcast_threshold: String(settings.data.settings.two_person_broadcast_threshold),
      approval_ttl_seconds: String(settings.data.settings.approval_ttl_seconds),
    });
  }, [settings.data]);

  async function save() {
    if (busy) return;
    const trimmed = reason.trim();
    if (trimmed.length < 3) return setError("A written reason (at least 3 characters) is required.");
    const payload: Record<string, number | string> = { reason: trimmed };
    for (const field of FIELDS) {
      const parsed = Number(values[field.key]);
      if (!Number.isInteger(parsed) || parsed <= 0) return setError(`${field.label} must be a positive whole number of seconds.`);
      payload[field.key] = parsed;
    }
    setBusy(true);
    setError("");
    const key = ledger.current.keyFor(operationFingerprint("security-config", payload));
    try {
      await run(
        () => governanceRequest("admin/governance/security-settings", payload, { idempotencyKey: key }),
        (result) => {
          ledger.current.reset();
          setReason("");
          notify(isApprovalPending(result) ? "Security policy change submitted for approval by a second administrator." : "Security policy updated.", "success");
          void queryClient.invalidateQueries({ queryKey: ["broka-admin"] });
        },
        "Change security policy",
      );
    } catch (caught) {
      setError(caught instanceof GovernanceRequestError ? caught.message : "The policy could not be updated.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="space-y-4">
      <div>
        <h2 className="text-sm font-semibold text-slate-100">Security policy</h2>
        <p className="mt-1 max-w-2xl text-xs leading-5 text-slate-500">
          Server-owned session and approval bounds. Secrets, API credentials and environment variables are never exposed or editable here. Changes require two-person approval.
        </p>
      </div>

      {settings.isLoading ? (
        <ResourceState state="loading" message="Loading security policy" />
      ) : settings.isError ? (
        <ResourceState state="error" message={settings.error instanceof Error ? settings.error.message : "Unable to load the security policy."} />
      ) : settings.data ? (
        <div className="nx-panel relative p-4">
          <div className="grid gap-3 sm:grid-cols-2">
            {FIELDS.map((field) => (
              <label key={field.key} className="block">
                <FieldLabel>{field.label} (seconds)</FieldLabel>
                <input
                  type="number"
                  min={1}
                  step={1}
                  value={values[field.key]}
                  disabled={!canManage}
                  onChange={(event) => setValues((current) => ({ ...current, [field.key]: event.target.value }))}
                  className={`${inputClass} disabled:opacity-60`}
                />
                <span className="mt-1 block text-[10.5px] leading-4 text-slate-500">{field.hint}</span>
              </label>
            ))}
          </div>
          {settings.data.updated_at ? (
            <p className="mt-3 text-[11px] text-slate-500">Last updated {formatDateTime(settings.data.updated_at)}{settings.data.updated_by ? ` by ${settings.data.updated_by}` : ""}.</p>
          ) : null}
          {canManage ? (
            <>
              <label className="mt-4 block">
                <FieldLabel>Reason for this change (required)</FieldLabel>
                <textarea value={reason} onChange={(event) => setReason(event.target.value)} rows={2} maxLength={500} className={`${inputClass} h-auto py-2`} placeholder="Recorded in the immutable audit trail" />
              </label>
              <FormError message={error} />
              <div className="mt-4 flex justify-end">
                <button type="button" disabled={busy} onClick={save} className="glint deck-button h-9 px-4 text-xs font-bold disabled:cursor-wait disabled:opacity-70">
                  {busy ? "Submitting…" : "Submit for approval"}
                </button>
              </div>
            </>
          ) : (
            <p className="mt-4 flex items-start gap-2 text-[11px] leading-5 text-slate-500">
              <ShieldCheck size={14} className="mt-0.5 shrink-0" /> You can read the policy but need the security-configuration permission to propose a change.
            </p>
          )}
        </div>
      ) : null}
    </div>
  );
}
