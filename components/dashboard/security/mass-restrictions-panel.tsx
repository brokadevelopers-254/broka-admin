"use client";

import { useRef, useState } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { Users } from "lucide-react";

import { IdempotencyKeyLedger, operationFingerprint } from "@/lib/communications/idempotency";
import { GovernanceRequestError, governanceRequest, isApprovalPending } from "@/lib/api/governance-client";
import { DialogShell, FieldLabel, FormError, inputClass } from "./dialog-shell";
import type { Notify, RunAction } from "./run";

const DURATIONS = [
  { value: "24h", label: "24 hours" },
  { value: "7d", label: "7 days" },
  { value: "30d", label: "30 days" },
  { value: "permanent", label: "Permanent" },
] as const;

type Duration = (typeof DURATIONS)[number]["value"];

/**
 * Bulk account restrictions. The API stages every request for a second
 * administrator's approval (a mass restriction can never be a single-click
 * action); nothing changes until that approval is executed.
 */
export function MassRestrictionsPanel({
  run,
  notify,
}: {
  run: RunAction;
  notify: Notify;
}) {
  const queryClient = useQueryClient();
  const ledger = useRef(new IdempotencyKeyLedger());
  const [userIds, setUserIds] = useState("");
  const [action, setAction] = useState<"restrict" | "suspend">("restrict");
  const [duration, setDuration] = useState<Duration>("7d");
  const [reason, setReason] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [confirm, setConfirm] = useState<string[] | null>(null);

  function parseIds() {
    return [...new Set(userIds.split(/[\s,;]+/).map((value) => value.trim()).filter(Boolean))];
  }

  function review() {
    const ids = parseIds();
    if (ids.length === 0) return setError("Enter at least one user id.");
    if (ids.length > 500) return setError("A single request may cover at most 500 accounts.");
    if (reason.trim().length < 3) return setError("A written reason (at least 3 characters) is required.");
    setError("");
    setConfirm(ids);
  }

  async function submit() {
    if (!confirm || busy) return;
    setBusy(true);
    setError("");
    const payload = {
      user_ids: confirm,
      action,
      duration: action === "suspend" ? duration : null,
      reason: reason.trim(),
    };
    const key = ledger.current.keyFor(operationFingerprint("mass-restriction", payload));
    try {
      await run(
        () => governanceRequest("admin/governance/mass-restrictions", payload, { idempotencyKey: key }),
        (result) => {
          ledger.current.reset();
          notify(
            isApprovalPending(result)
              ? `${confirm.length} account(s) submitted for ${action === "suspend" ? "suspension" : "restriction"}. A second administrator must approve before anything changes.`
              : "Mass restriction applied.",
            "success",
          );
          setConfirm(null);
          setUserIds("");
          setReason("");
          void queryClient.invalidateQueries({ queryKey: ["broka-admin"] });
        },
        `Mass ${action} of ${confirm.length} account(s)`,
      );
    } catch (caught) {
      setError(caught instanceof GovernanceRequestError ? caught.message : "The request could not be submitted.");
      setConfirm(null);
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="space-y-4">
      <div>
        <h2 className="text-sm font-semibold text-slate-100">Mass account restrictions</h2>
        <p className="mt-1 max-w-2xl text-xs leading-5 text-slate-500">
          Restrict or suspend a list of accounts in one action. Every request is staged for two-person approval, records the affected ids, and applies only when a second authorised administrator approves it.
        </p>
      </div>

      <div className="nx-panel relative p-4">
        <label className="block">
          <FieldLabel>User ids (comma, space or newline separated)</FieldLabel>
          <textarea
            value={userIds}
            onChange={(event) => setUserIds(event.target.value)}
            rows={4}
            className={`${inputClass} h-auto py-2 font-mono text-[12px]`}
            placeholder="usr_123, usr_456"
          />
        </label>
        <div className="mt-3 grid gap-3 sm:grid-cols-2">
          <label className="block">
            <FieldLabel>Action</FieldLabel>
            <select value={action} onChange={(event) => setAction(event.target.value as "restrict" | "suspend")} className={inputClass}>
              <option value="restrict">Restrict account</option>
              <option value="suspend">Suspend account</option>
            </select>
          </label>
          {action === "suspend" ? (
            <label className="block">
              <FieldLabel>Duration</FieldLabel>
              <select value={duration} onChange={(event) => setDuration(event.target.value as Duration)} className={inputClass}>
                {DURATIONS.map((option) => (
                  <option key={option.value} value={option.value}>{option.label}</option>
                ))}
              </select>
            </label>
          ) : null}
        </div>
        <label className="mt-3 block">
          <FieldLabel>Reason (required)</FieldLabel>
          <textarea value={reason} onChange={(event) => setReason(event.target.value)} rows={2} maxLength={500} className={`${inputClass} h-auto py-2`} placeholder="Evidence and why this action is necessary" />
        </label>
        <FormError message={error} />
        <div className="mt-4 flex justify-end">
          <button type="button" onClick={review} className="glint deck-button h-9 px-4 text-xs font-bold">
            Review request
          </button>
        </div>
      </div>

      {confirm ? (
        <DialogShell
          title="Submit mass restriction for approval?"
          subtitle="Nothing changes until a second administrator approves this request."
          onClose={() => setConfirm(null)}
        >
          <div className="nx-inset rounded-xl p-3 text-xs leading-5 text-slate-300">
            <p className="flex items-center gap-2 font-semibold text-slate-100"><Users size={14} /> {confirm.length} account(s) will be {action === "suspend" ? "suspended" : "restricted"}{action === "suspend" ? ` for ${DURATIONS.find((option) => option.value === duration)?.label.toLowerCase()}` : ""}.</p>
            <p className="mt-2 break-all font-mono text-[11px] text-slate-400">{confirm.join(", ")}</p>
            <p className="mt-2 text-slate-400">Reason: {reason.trim()}</p>
          </div>
          <FormError message={error} />
          <div className="mt-4 flex justify-end gap-2">
            <button type="button" onClick={() => setConfirm(null)} className="rounded-lg border border-white/10 px-3 py-2 text-xs font-semibold text-slate-300 hover:border-white/25">Back</button>
            <button type="button" disabled={busy} onClick={submit} className="glint deck-button h-9 px-4 text-xs font-bold disabled:cursor-wait disabled:opacity-70">
              {busy ? "Submitting…" : "Submit for approval"}
            </button>
          </div>
        </DialogShell>
      ) : null}
    </div>
  );
}
