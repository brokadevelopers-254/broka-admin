"use client";

import { useMemo, useRef, useState } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { CheckCircle2, ShieldAlert, XCircle } from "lucide-react";

import { useAdminResource } from "@/hooks/use-admin-resource";
import { IdempotencyKeyLedger, operationFingerprint } from "@/lib/communications/idempotency";
import { formatDateTime } from "@/lib/format";
import { GovernanceRequestError, governanceRequest, isApprovalPending } from "@/lib/api/governance-client";
import type { ApprovalOutcome, ApprovalSummary } from "@/lib/api/governance-schemas";
import { ResourceState, StatusBadge, type Tone } from "@/components/ui/primitives";
import { DialogShell, FieldLabel, FormError, inputClass } from "./dialog-shell";
import type { Notify, RunAction } from "./run";

const ACTION_LABELS: Record<string, string> = {
  "admin.promote": "Promote to administrator",
  "admin.revoke": "Remove administrator access",
  "admin.role_save": "Save administrator role",
  "admin.roles_assign": "Assign administrator roles",
  "admin.permissions_assign": "Change direct permissions",
  "users.mass_restrict": "Mass account restriction",
  "security.config": "Security policy change",
};

const STATUS_META: Record<string, { label: string; tone: Tone }> = {
  pending: { label: "Pending", tone: "warning" },
  executed: { label: "Executed", tone: "success" },
  rejected: { label: "Rejected", tone: "danger" },
  cancelled: { label: "Cancelled", tone: "neutral" },
  expired: { label: "Expired", tone: "neutral" },
  failed: { label: "Failed", tone: "danger" },
  executing: { label: "Executing", tone: "info" },
};

const FILTERS = ["pending", "all", "executed", "rejected", "cancelled", "expired", "failed"] as const;

type Decision = "approve" | "reject" | "cancel";

function JsonBlock({ value }: { value: unknown }) {
  if (value === undefined || value === null) return null;
  return (
    <pre className="max-h-56 overflow-auto rounded-lg border border-white/[0.07] bg-black/30 p-3 font-mono text-[11px] leading-5 text-slate-300">
      {JSON.stringify(value, null, 2)}
    </pre>
  );
}

export function ApprovalsPanel({
  currentUserId,
  canManageGovernance,
  run,
  notify,
}: {
  currentUserId: string;
  canManageGovernance: boolean;
  run: RunAction;
  notify: Notify;
}) {
  const queryClient = useQueryClient();
  const ledger = useRef(new IdempotencyKeyLedger());
  const [filter, setFilter] = useState<(typeof FILTERS)[number]>("pending");
  const [expanded, setExpanded] = useState<string | null>(null);
  const [decision, setDecision] = useState<{ approval: ApprovalSummary; action: Decision } | null>(null);
  const [reason, setReason] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  const params = useMemo(() => {
    const query = new URLSearchParams({ status: filter, limit: "100" });
    return query;
  }, [filter]);
  const approvals = useAdminResource("governanceApprovals", params);

  function openDecision(approval: ApprovalSummary, action: Decision) {
    setDecision({ approval, action });
    setReason("");
    setError("");
  }

  async function submitDecision() {
    if (!decision || busy) return;
    const trimmed = reason.trim();
    if (decision.action === "reject" && trimmed.length < 3) {
      setError("Give a reason (at least 3 characters) for rejecting this request.");
      return;
    }
    if (trimmed.length > 500) {
      setError("A reason may be at most 500 characters.");
      return;
    }
    setBusy(true);
    setError("");
    const { approval, action } = decision;
    const path = `admin/governance/approvals/${encodeURIComponent(approval.id)}/${action}`;
    const key = ledger.current.keyFor(operationFingerprint(`approval-${action}:${approval.id}`, { reason: trimmed }));
    try {
      await run(
        () => governanceRequest<ApprovalOutcome | { ok: true; approval: ApprovalSummary }>(path, trimmed ? { reason: trimmed } : {}, { idempotencyKey: key }),
        (result) => {
          ledger.current.reset();
          const pending = isApprovalPending(result);
          notify(
            pending
              ? "The action was submitted for approval by a second administrator."
              : action === "approve"
                ? `Approved and executed${(result as { replayed?: boolean }).replayed ? " (this request had already been executed — no duplicate change was made)" : ""}.`
                : action === "reject"
                  ? "Request rejected."
                  : "Request cancelled.",
            "success",
          );
          setDecision(null);
          void queryClient.invalidateQueries({ queryKey: ["broka-admin"] });
        },
        `${action === "approve" ? "Approve" : action === "reject" ? "Reject" : "Cancel"} ${ACTION_LABELS[approval.action_type] ?? approval.action_type}`,
      );
    } catch (caught) {
      setError(caught instanceof GovernanceRequestError ? caught.message : "The decision could not be recorded.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-sm font-semibold text-slate-100">Two-person approvals</h2>
          <p className="mt-1 text-xs leading-5 text-slate-500">
            Exceptionally sensitive actions are staged here. A different administrator who holds the underlying permission must approve; nobody can approve their own request.
          </p>
        </div>
        <div className="flex flex-wrap gap-1.5" role="tablist" aria-label="Approval status filter">
          {FILTERS.map((value) => (
            <button
              key={value}
              type="button"
              role="tab"
              aria-selected={filter === value}
              onClick={() => setFilter(value)}
              className={`rounded-lg border px-2.5 py-1.5 text-[11px] font-semibold capitalize transition ${filter === value ? "border-[#8b75ff]/50 bg-[#8b75ff]/15 text-[#ded8ff]" : "border-white/10 text-slate-400 hover:border-white/25"}`}
            >
              {value}
            </button>
          ))}
        </div>
      </div>

      {approvals.isLoading ? (
        <ResourceState state="loading" message="Loading approval queue" />
      ) : approvals.isError ? (
        <ResourceState state="error" message={approvals.error instanceof Error ? approvals.error.message : "Unable to load approvals."} />
      ) : !approvals.data || approvals.data.items.length === 0 ? (
        <ResourceState state="empty" message={filter === "pending" ? "No requests are waiting for a second administrator." : "No approval requests match this filter."} />
      ) : (
        <ul className="space-y-3">
          {(approvals.data?.items ?? []).map((approval) => {
            const meta = STATUS_META[approval.status] ?? { label: approval.status, tone: "neutral" as Tone };
            const own = approval.requested_by_id === currentUserId;
            const open = expanded === approval.id;
            const isPending = approval.status === "pending";
            return (
              <li key={approval.id} className="nx-panel relative p-4">
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div className="min-w-0">
                    <div className="flex flex-wrap items-center gap-2">
                      <p className="text-sm font-semibold text-slate-100">{ACTION_LABELS[approval.action_type] ?? approval.action_type}</p>
                      <StatusBadge tone={meta.tone}>{meta.label}</StatusBadge>
                      {own ? <StatusBadge tone="info">Your request</StatusBadge> : null}
                    </div>
                    <p className="mt-1 text-xs leading-5 text-slate-400">{approval.reason}</p>
                    <p className="mt-1.5 flex flex-wrap gap-x-4 gap-y-1 text-[11px] text-slate-500">
                      <span>Requested {approval.requested_at ? formatDateTime(approval.requested_at) : "—"}</span>
                      {approval.requested_by_name ? <span>By {approval.requested_by_name}</span> : null}
                      {isPending && approval.expires_at ? <span>Expires {formatDateTime(approval.expires_at)}</span> : null}
                      {approval.decided_by_name ? <span>Decided by {approval.decided_by_name}</span> : null}
                      {approval.decision_reason ? <span>Note: {approval.decision_reason}</span> : null}
                    </p>
                  </div>
                  <div className="flex flex-wrap gap-2">
                    {isPending && !own ? (
                      <button type="button" onClick={() => openDecision(approval, "approve")} className="inline-flex items-center gap-1.5 rounded-lg border border-emerald-400/25 bg-emerald-400/10 px-3 py-1.5 text-[11px] font-bold text-emerald-200 hover:border-emerald-300/45">
                        <CheckCircle2 size={13} /> Approve
                      </button>
                    ) : null}
                    {isPending && !own ? (
                      <button type="button" onClick={() => openDecision(approval, "reject")} className="inline-flex items-center gap-1.5 rounded-lg border border-rose-400/25 bg-rose-400/10 px-3 py-1.5 text-[11px] font-bold text-rose-200 hover:border-rose-300/45">
                        <XCircle size={13} /> Reject
                      </button>
                    ) : null}
                    {isPending && (own || canManageGovernance) ? (
                      <button type="button" onClick={() => openDecision(approval, "cancel")} className="inline-flex items-center gap-1.5 rounded-lg border border-white/10 px-3 py-1.5 text-[11px] font-bold text-slate-300 hover:border-white/25">
                        Cancel request
                      </button>
                    ) : null}
                    <button type="button" onClick={() => setExpanded(open ? null : approval.id)} aria-expanded={open} className="rounded-lg border border-white/10 px-3 py-1.5 text-[11px] font-semibold text-slate-300 hover:border-white/25">
                      {open ? "Hide details" : "Details"}
                    </button>
                  </div>
                </div>
                {isPending && own ? (
                  <p className="mt-3 flex items-start gap-2 rounded-lg border border-amber-300/15 bg-amber-300/[0.05] p-2.5 text-[11px] leading-5 text-amber-200/90">
                    <ShieldAlert size={14} className="mt-0.5 shrink-0" /> You cannot approve your own request. Another authorised administrator must decide it.
                  </p>
                ) : null}
                {open ? (
                  <div className="mt-3 grid gap-3 border-t border-white/[0.07] pt-3 sm:grid-cols-2">
                    <div className="sm:col-span-2">
                      <p className="mb-1.5 text-[10px] font-bold uppercase tracking-[0.14em] text-slate-500">Requested change</p>
                      <JsonBlock value={approval.payload} />
                    </div>
                    {approval.previous_state !== undefined && approval.previous_state !== null ? (
                      <div>
                        <p className="mb-1.5 text-[10px] font-bold uppercase tracking-[0.14em] text-slate-500">Previous state</p>
                        <JsonBlock value={approval.previous_state} />
                      </div>
                    ) : null}
                    {approval.resulting_state !== undefined && approval.resulting_state !== null ? (
                      <div>
                        <p className="mb-1.5 text-[10px] font-bold uppercase tracking-[0.14em] text-slate-500">Resulting state</p>
                        <JsonBlock value={approval.resulting_state} />
                      </div>
                    ) : null}
                    {approval.outcome !== undefined && approval.outcome !== null ? (
                      <div className="sm:col-span-2">
                        <p className="mb-1.5 text-[10px] font-bold uppercase tracking-[0.14em] text-slate-500">Outcome</p>
                        <JsonBlock value={approval.outcome} />
                      </div>
                    ) : null}
                  </div>
                ) : null}
              </li>
            );
          })}
        </ul>
      )}

      {decision ? (
        <DialogShell
          title={
            decision.action === "approve"
              ? "Approve this request?"
              : decision.action === "reject"
                ? "Reject this request"
                : "Cancel this request"
          }
          subtitle={`${ACTION_LABELS[decision.approval.action_type] ?? decision.approval.action_type} — ${decision.approval.reason}`}
          onClose={() => setDecision(null)}
        >
          {decision.action === "approve" ? (
            <p className="text-[12px] leading-5 text-slate-400">
              Approving runs the change immediately in one transaction and records your name, the time and the before/after state. The initiator cannot approve their own request.
            </p>
          ) : null}
          <label className="mt-3 block">
            <FieldLabel>{decision.action === "reject" ? "Reason (required)" : "Note (optional)"}</FieldLabel>
            <textarea
              value={reason}
              onChange={(event) => setReason(event.target.value)}
              maxLength={500}
              rows={3}
              className={`${inputClass} h-auto py-2`}
              placeholder={decision.action === "reject" ? "Why this request is being rejected" : "Anything the audit trail should record"}
            />
          </label>
          <FormError message={error} />
          <div className="mt-5 flex justify-end gap-2">
            <button type="button" onClick={() => setDecision(null)} className="rounded-lg border border-white/10 px-3 py-2 text-xs font-semibold text-slate-300 hover:border-white/25">Back</button>
            <button type="button" disabled={busy} onClick={submitDecision} className="glint deck-button h-9 px-4 text-xs font-bold disabled:cursor-wait disabled:opacity-70">
              {busy ? "Recording…" : decision.action === "approve" ? "Approve and execute" : decision.action === "reject" ? "Reject request" : "Cancel request"}
            </button>
          </div>
        </DialogShell>
      ) : null}
    </div>
  );
}
