"use client";

import { AlertTriangle, ArrowUpRight, BellRing, CheckCircle2, CircleAlert, Info, PlayCircle, RefreshCw, SlidersHorizontal, UserPlus } from "lucide-react";
import Link from "next/link";
import { useState } from "react";

import {
  useAdminAlerts,
  useAcknowledgeAlert,
  useAssignAlert,
  useEvaluateAlerts,
  useResolveAlert,
} from "@/hooks/use-alerts";
import { useAlertsStream } from "@/hooks/use-alerts-stream";
import { AdminRequestError, isEndpointMissing, useAdminResource } from "@/hooks/use-admin-resource";
import { DataFreshness, PageHeader, Panel } from "@/components/intelligence/visuals";
import { InfoTip } from "@/components/ui/tooltip";
import { ResourceState, StatusBadge, UnavailablePanel } from "@/components/ui/primitives";
import { RelativeTime } from "@/components/ui/relative-time";
import type { AdminAlert, AlertEvaluationResult } from "@/lib/api/schemas";
import { cn } from "@/lib/utils";

function severityTone(severity: AdminAlert["severity"]): "danger" | "warning" | "info" | "neutral" {
  if (severity === "critical" || severity === "high") return "danger";
  if (severity === "medium") return "warning";
  if (severity === "low") return "info";
  return "neutral";
}

function AlertCard({
  alert,
  currentUserId,
}: {
  alert: AdminAlert;
  currentUserId: string | null;
}) {
  const acknowledge = useAcknowledgeAlert();
  const resolve = useResolveAlert();
  const assign = useAssignAlert();
  const [confirmingResolve, setConfirmingResolve] = useState(false);
  const [resolutionNotes, setResolutionNotes] = useState("");
  const [actionError, setActionError] = useState<string | null>(null);
  const busy = acknowledge.isPending || resolve.isPending || assign.isPending;

  async function onAcknowledge() {
    setActionError(null);
    try {
      await acknowledge.mutateAsync({ id: alert.id });
    } catch (error) {
      setActionError(error instanceof Error ? error.message : "Acknowledgement failed.");
    }
  }

  async function onResolve() {
    setActionError(null);
    try {
      await resolve.mutateAsync({ id: alert.id, notes: resolutionNotes.trim() || undefined });
      setConfirmingResolve(false);
      setResolutionNotes("");
    } catch (error) {
      setActionError(error instanceof Error ? error.message : "Resolution failed.");
    }
  }

  async function onAssign(assigneeId: string | null) {
    setActionError(null);
    try {
      await assign.mutateAsync({ id: alert.id, assignee_id: assigneeId });
    } catch (error) {
      setActionError(
        error instanceof AdminRequestError && error.status === 403
          ? "Assigning alerts requires the manage-users permission (can_manage_users)."
          : error instanceof Error
            ? error.message
            : "Assignment failed.",
      );
    }
  }

  const Icon = alert.severity === "critical" || alert.severity === "high" ? AlertTriangle : alert.severity === "info" ? Info : CircleAlert;
  const tone = severityTone(alert.severity);
  const occurrences = alert.occurrence_count ?? 1;
  const firstDetected = alert.first_detected_at ?? alert.created_at;
  const lastDetected = alert.last_detected_at ?? alert.created_at;
  const assigneeLabel = alert.assigned_to ? (alert.assigned_to_name || alert.assigned_to) : "Unassigned";
  const isAssignedToMe = Boolean(currentUserId && alert.assigned_to === currentUserId);

  return (
    <article className={cn("insight-card relative flex flex-col gap-3 overflow-hidden rounded-2xl border p-4 pl-5 transition duration-200 hover:-translate-y-0.5 motion-reduce:hover:translate-y-0 hover:shadow-[0_18px_44px_rgba(0,0,0,0.3)]", tone === "danger" ? "border-rose-400/25 bg-rose-400/[0.045]" : tone === "warning" ? "border-amber-300/20 bg-amber-300/[0.035]" : "border-white/[0.08] bg-white/[0.02]")}>
      <span className="pointer-events-none absolute inset-x-0 top-0 h-px bg-gradient-to-r from-transparent via-[#8b75ff]/40 to-transparent" aria-hidden="true" />
      <span className={cn("absolute inset-y-3 left-0 w-[3px] rounded-r-full", tone === "danger" ? "bg-rose-400 shadow-[0_0_20px_rgba(251,113,133,0.5)]" : tone === "warning" ? "bg-amber-300" : "bg-slate-500")} aria-hidden="true" />
      <div className="flex items-start gap-3">
        <span className={cn("mt-0.5 grid h-8 w-8 shrink-0 place-items-center rounded-lg border", tone === "danger" ? "border-rose-300/25 bg-rose-400/10 text-rose-200" : tone === "warning" ? "border-amber-300/25 bg-amber-300/10 text-amber-200" : "border-cyan-300/20 bg-cyan-300/10 text-cyan-200")}>
          <Icon size={16} aria-hidden="true" />
        </span>
        <div className="min-w-0 flex-1">
          <div className="flex flex-wrap items-center gap-1.5">
            <StatusBadge tone={tone}>{alert.severity}</StatusBadge>
            <StatusBadge tone={alert.status === "open" ? "warning" : alert.status === "acknowledged" ? "info" : "success"}>{alert.status}</StatusBadge>
            {occurrences > 1 ? <StatusBadge tone="info">{occurrences} occurrences</StatusBadge> : null}
            {alert.escalated_at ? <StatusBadge tone="danger">Escalated</StatusBadge> : null}
          </div>
          <p className="mt-2 text-sm font-semibold leading-snug text-slate-100">{alert.title}</p>
          {alert.body ? <p className="mt-1 text-[11px] leading-5 text-slate-400">{alert.body}</p> : null}
          <div className="mt-2 grid grid-cols-1 gap-1 text-[10px] text-slate-400 sm:grid-cols-2">
            <p>Source: <span className="rounded border border-white/[0.07] bg-white/[0.03] px-1.5 py-0.5 font-mono text-slate-300">{alert.source || "manual"}</span> · Kind <span className="font-mono text-slate-300">{alert.kind}</span></p>
            <p>Assignee: <span className="font-semibold text-slate-200">{assigneeLabel}</span></p>
            <p>First detected: {firstDetected ? <RelativeTime iso={firstDetected} /> : "—"}</p>
            <p>Last detected: {lastDetected ? <RelativeTime iso={lastDetected} /> : "—"}</p>
          </div>
          <p className="mt-1.5 flex flex-wrap items-center gap-1.5 text-[10px] text-slate-500">
            <span>{alert.acknowledged_by ? <>Acknowledged by <span className="font-mono text-slate-400">{alert.acknowledged_by}</span></> : "Not acknowledged"}</span>
            {alert.status === "resolved" && alert.resolved_at ? <span>· Resolved <RelativeTime iso={alert.resolved_at} /></span> : null}
          </p>
          {alert.status === "resolved" && alert.resolution_notes ? (
            <p className="mt-2 rounded-lg border border-emerald-400/15 bg-emerald-400/[0.05] px-2.5 py-2 text-[11px] leading-5 text-emerald-100">
              <span className="font-semibold">Resolution notes: </span>
              {alert.resolution_notes}
            </p>
          ) : null}
        </div>
      </div>

      {confirmingResolve ? (
        <div className="rounded-xl border border-emerald-300/25 bg-emerald-400/[0.06] p-3 text-xs text-emerald-100">
          <label className="block font-semibold" htmlFor={`resolve-notes-${alert.id}`}>Resolution notes for this alert (optional)</label>
          <textarea
            id={`resolve-notes-${alert.id}`}
            aria-label={`Resolution notes for ${alert.title}`}
            value={resolutionNotes}
            maxLength={2000}
            rows={2}
            onChange={(event) => setResolutionNotes(event.target.value)}
            placeholder="What was the cause and what was done to resolve it? Saved in the audit trail."
            className="focus-ring mt-1.5 w-full rounded-lg border border-white/10 bg-[#080a14] px-2.5 py-1.5 text-xs text-slate-100 placeholder:text-slate-500"
          />
          <div className="mt-2 flex flex-wrap items-center gap-2">
            <button type="button" onClick={onResolve} disabled={busy} className="focus-ring rounded-lg bg-emerald-400/20 px-3 py-1.5 text-[11px] font-semibold text-emerald-100 hover:bg-emerald-400/30 disabled:opacity-50">
              {resolve.isPending ? "Resolving…" : "Confirm resolve"}
            </button>
            <button type="button" onClick={() => setConfirmingResolve(false)} disabled={busy} className="focus-ring rounded-lg border border-white/10 px-2.5 py-1.5 text-[11px] text-slate-300 hover:text-white">Cancel</button>
          </div>
        </div>
      ) : null}

      <div className="mt-auto flex flex-wrap items-center gap-2 border-t border-white/[0.055] pt-2.5">
        {alert.href ? <Link href={alert.href} className="focus-ring inline-flex w-fit items-center gap-1.5 rounded-lg border border-white/[0.09] bg-white/[0.03] px-2.5 py-1.5 text-[11px] font-semibold text-slate-200 transition hover:border-[#8b75ff]/40 hover:text-[#ded8ff]">Open record <ArrowUpRight size={11} aria-hidden="true" /></Link> : null}
        {alert.status === "open" ? <button type="button" onClick={onAcknowledge} disabled={busy} className="focus-ring inline-flex items-center gap-1.5 rounded-lg border border-cyan-300/25 bg-cyan-300/10 px-2.5 py-1.5 text-[11px] font-semibold text-cyan-200 transition hover:bg-cyan-300/20 disabled:opacity-50">{acknowledge.isPending ? "Acknowledging…" : "Acknowledge"}</button> : null}
        {alert.status !== "resolved" && !confirmingResolve ? (
          <button type="button" onClick={() => setConfirmingResolve(true)} disabled={busy} className="focus-ring rounded-lg border border-emerald-300/25 bg-emerald-400/10 px-2.5 py-1.5 text-[11px] font-semibold text-emerald-200 transition hover:bg-emerald-400/20 disabled:opacity-50">Resolve</button>
        ) : null}
        {alert.status !== "resolved" ? (
          isAssignedToMe ? (
            <button type="button" onClick={() => onAssign(null)} disabled={busy || !currentUserId} className="focus-ring inline-flex items-center gap-1 rounded-lg border border-white/[0.09] bg-white/[0.03] px-2.5 py-1.5 text-[11px] font-semibold text-slate-300 transition hover:text-white disabled:opacity-50">
              Unassign from me
            </button>
          ) : (
            <button
              type="button"
              onClick={() => currentUserId && onAssign(currentUserId)}
              disabled={busy || !currentUserId}
              title={currentUserId ? "Assign this alert to your administrator account" : "Loading your administrator id…"}
              className="focus-ring inline-flex items-center gap-1 rounded-lg border border-[#8b75ff]/30 bg-[#8b75ff]/10 px-2.5 py-1.5 text-[11px] font-semibold text-[#ded8ff] transition hover:bg-[#8b75ff]/20 disabled:opacity-50"
            >
              <UserPlus size={11} aria-hidden="true" />
              {assign.isPending ? "Assigning…" : "Assign to me"}
            </button>
          )
        ) : null}
      </div>
      {actionError ? <p className="text-[11px] text-rose-200" role="alert">{actionError}</p> : null}
    </article>
  );
}

export function AlertCenter() {
  const [severity, setSeverity] = useState("all");
  const [status, setStatus] = useState("open");
  const [source, setSource] = useState("all");
  const [assignment, setAssignment] = useState<"all" | "me" | "unassigned">("all");
  const [evaluationSummary, setEvaluationSummary] = useState<AlertEvaluationResult | null>(null);
  const [evaluationError, setEvaluationError] = useState<string | null>(null);

  const authStatus = useAdminResource("adminAuthStatus");
  const currentUserId = authStatus.data && typeof authStatus.data.user_id === "string" ? authStatus.data.user_id : null;

  const assignedToParam = assignment === "all" ? undefined : assignment === "unassigned" ? "unassigned" : (currentUserId ?? "__current_admin_unknown__");
  const alerts = useAdminAlerts({ severity, status, source, assigned_to: assignedToParam, limit: 50, offset: 0 });
  const evaluate = useEvaluateAlerts();
  const stream = useAlertsStream();

  async function onRunChecks() {
    setEvaluationError(null);
    setEvaluationSummary(null);
    try {
      const summary = await evaluate.mutateAsync();
      setEvaluationSummary(summary);
    } catch (error) {
      setEvaluationError(
        error instanceof AdminRequestError && error.status === 403
          ? "Running alert checks requires the manage-users permission (can_manage_users). Your role can still review and acknowledge alerts."
          : error instanceof Error
            ? error.message
            : "Alert evaluation could not be run.",
      );
    }
  }

  if (alerts.isLoading) {
    return (
      <div className="space-y-6">
        <PageHeader accent="rose" eyebrow="Operational awareness" title="Alert Centre" description="Persisted admin alerts with acknowledgement and resolution." icon={<BellRing size={14} />} />
        <div className="data-panel p-5"><ResourceState state="loading" message="Loading the persisted alert feed from the backend." /></div>
      </div>
    );
  }

  const error = alerts.error instanceof AdminRequestError ? alerts.error : null;
  if (alerts.isError) {
    if (isEndpointMissing(alerts.error)) {
      return (
        <div className="space-y-6">
          <PageHeader accent="rose" eyebrow="Operational awareness" title="Alert Centre" description="Persisted admin alerts with acknowledgement and resolution." icon={<BellRing size={14} />} meta={<DataFreshness label="Persisted alert feed" state="unavailable" source="GET /admin/alerts is not served by this backend yet." />} actions={<StatusBadge tone="warning">Backend upgrade required</StatusBadge>} />
          <UnavailablePanel title="Alert source not deployed" detail="The deployed backend does not expose GET /admin/alerts yet (HTTP 404). The feed activates automatically after the backend upgrade." />
        </div>
      );
    }
    if (error?.status === 401) return <div className="data-panel p-5"><ResourceState state="unauthorized" message="Your session has expired. Returning to sign in…" /></div>;
    if (error?.status === 403) return <div className="data-panel p-5"><ResourceState state="forbidden" message="Your BROKA account is not authorized for the alert feed." /></div>;
    return <div className="data-panel p-5"><ResourceState state="error" message={alerts.error instanceof Error ? alerts.error.message : "Unable to load alerts."} action={<button type="button" onClick={() => alerts.refetch()} className="focus-ring rounded-lg border border-white/[0.09] px-3 py-1.5 text-xs font-semibold text-slate-200">Retry</button>} /></div>;
  }

  const items = alerts.data?.items ?? [];
  const unread = alerts.data?.unread ?? 0;
  const critical = items.filter((alert) => alert.severity === "critical" || alert.severity === "high").length;
  const sourceOptions = Array.from(new Set(["alert_evaluator", "manual", ...items.map((a) => a.source).filter((s): s is string => Boolean(s))]));

  return (
    <div className="space-y-6">
      <PageHeader
        eyebrow="Operational awareness"
        title="Alert Centre"
        description="Persisted admin alerts from automated rule checks and the reconciliation bridge. Duplicate detections fold into one alert with occurrence counts; acknowledgement, assignment and resolution notes are audited."
        icon={<BellRing size={14} />}
        meta={<DataFreshness
          label="Persisted alert feed"
          state={alerts.isLoading ? "loading" : alerts.isError ? "error" : "ready"}
          windowLabel={`${items.length} in view · ${status} / ${severity}`}
          source="GET /admin/alerts for the persisted ledger. SSE stream state is reported separately and does not prove backend health."
        />}
        actions={<>
          <span className="inline-flex items-center gap-1"><StatusBadge tone={stream.status === "connected" ? "success" : stream.status === "connecting" ? "warning" : "neutral"}>{stream.status === "connected" ? "Live" : stream.status === "connecting" ? "Connecting" : "Offline"}</StatusBadge><InfoTip label="Live alert stream">Alerts stream over SSE and replay on reconnect. Offline falls back to polling; it does not mean the backend is healthy or unhealthy.</InfoTip></span>
          {unread > 0 ? <StatusBadge tone="info">{unread} unread</StatusBadge> : <StatusBadge tone="success">All read</StatusBadge>}
          <button
            type="button"
            onClick={() => void onRunChecks()}
            disabled={evaluate.isPending}
            className="focus-ring inline-flex items-center gap-1.5 rounded-lg border border-[#8b75ff]/35 bg-[#8b75ff]/10 px-3 py-1.5 text-xs font-semibold text-[#ded8ff] transition hover:bg-[#8b75ff]/20 disabled:opacity-50"
          >
            <PlayCircle size={13} className={evaluate.isPending ? "animate-pulse" : ""} aria-hidden="true" />
            {evaluate.isPending ? "Running alert checks…" : "Run alert checks now"}
          </button>
          <button type="button" onClick={() => alerts.refetch()} disabled={alerts.isFetching} className="focus-ring inline-flex items-center gap-1.5 rounded-lg border border-white/[0.09] px-3 py-1.5 text-xs font-semibold text-slate-300 transition hover:text-white disabled:opacity-50"><RefreshCw size={13} className={alerts.isFetching ? "animate-spin" : ""} aria-hidden="true" />Refresh</button>
        </>}
      />

      {evaluationSummary ? (
        <div role="status" className="rounded-xl border border-emerald-400/25 bg-emerald-400/[0.07] px-4 py-3 text-xs text-emerald-100">
          <p className="font-semibold">Operational alert checks completed ({evaluationSummary.rules_checked} rules evaluated).</p>
          <p className="mt-1 text-emerald-200/85">
            {evaluationSummary.raised_or_updated.length} alert{evaluationSummary.raised_or_updated.length === 1 ? "" : "s"} raised or updated (deduplicated), {evaluationSummary.auto_resolved} auto-resolved back to normal
            {evaluationSummary.skipped_no_data.length ? `, ${evaluationSummary.skipped_no_data.length} skipped for insufficient telemetry` : ""}
            {evaluationSummary.hysteresis.length ? `, ${evaluationSummary.hysteresis.length} holding inside hysteresis band` : ""}. Redis reachable: {evaluationSummary.redis_reachable === false ? "no" : "yes"}.
          </p>
        </div>
      ) : null}
      {evaluationError ? <p role="alert" className="rounded-xl border border-rose-400/25 bg-rose-400/[0.07] px-4 py-3 text-xs text-rose-200">{evaluationError}</p> : null}

      <section className="grid grid-cols-1 gap-3 sm:grid-cols-3" aria-label="Alert summary">
        <div className="nx-kpi-card nx-kpi-violet"><p className="text-[10px] font-semibold uppercase tracking-[0.13em] text-slate-500">In view</p><p className="mt-2 font-display text-2xl font-bold tabular-nums text-white">{items.length}</p><p className="mt-1 text-[10px] text-slate-500">{status === "all" ? "all statuses" : status} · {severity === "all" ? "all severities" : severity}</p></div>
        <div className="nx-kpi-card nx-kpi-violet"><p className="text-[10px] font-semibold uppercase tracking-[0.13em] text-slate-500">High / critical</p><p className="mt-2 font-display text-2xl font-bold tabular-nums text-rose-300">{critical}</p><p className="mt-1 text-[10px] text-slate-500">in the current filter</p></div>
        <div className="nx-kpi-card nx-kpi-violet"><p className="text-[10px] font-semibold uppercase tracking-[0.13em] text-slate-500">Unread</p><p className="mt-2 font-display text-2xl font-bold tabular-nums text-[#ded8ff]">{unread}</p><p className="mt-1 text-[10px] text-slate-500">per the persisted feed</p></div>
      </section>

      <section className="nx-panel relative p-4" aria-label="Alert filters">
        <div className="flex flex-wrap items-center gap-3">
          <span className="inline-flex items-center gap-1.5 text-[10px] font-bold uppercase tracking-[0.14em] text-slate-500"><SlidersHorizontal size={12} aria-hidden="true" />Filters</span>
          <label className="inline-flex items-center gap-2 text-xs text-slate-400">Severity
            <select value={severity} onChange={(event) => setSeverity(event.target.value)} className="focus-ring rounded-lg border border-white/[0.08] bg-black/30 px-3 py-2 text-xs font-semibold text-slate-200 outline-none transition hover:border-[#8b75ff]/35 [&>option]:bg-[#0b0e1a]">
              {["all", "critical", "high", "medium", "low", "info"].map((value) => <option key={value} value={value}>{value === "all" ? "All severities" : value}</option>)}
            </select>
          </label>
          <label className="inline-flex items-center gap-2 text-xs text-slate-400">Status
            <select value={status} onChange={(event) => setStatus(event.target.value)} className="focus-ring rounded-lg border border-white/[0.08] bg-black/30 px-3 py-2 text-xs font-semibold text-slate-200 outline-none transition hover:border-[#8b75ff]/35 [&>option]:bg-[#0b0e1a]">
              {["all", "open", "acknowledged", "resolved"].map((value) => <option key={value} value={value}>{value === "all" ? "All statuses" : value}</option>)}
            </select>
          </label>
          <label className="inline-flex items-center gap-2 text-xs text-slate-400">Source
            <select value={source} onChange={(event) => setSource(event.target.value)} className="focus-ring rounded-lg border border-white/[0.08] bg-black/30 px-3 py-2 text-xs font-semibold text-slate-200 outline-none transition hover:border-[#8b75ff]/35 [&>option]:bg-[#0b0e1a]">
              <option value="all">All sources</option>
              {sourceOptions.map((value) => <option key={value} value={value}>{value}</option>)}
            </select>
          </label>
          <label className="inline-flex items-center gap-2 text-xs text-slate-400">Assigned
            <select
              value={assignment}
              onChange={(event) => setAssignment(event.target.value as typeof assignment)}
              aria-label="Assigned administrator filter"
              className="focus-ring rounded-lg border border-white/[0.08] bg-black/30 px-3 py-2 text-xs font-semibold text-slate-200 outline-none transition hover:border-[#8b75ff]/35 [&>option]:bg-[#0b0e1a]"
            >
              <option value="all">Anyone</option>
              <option value="me">Assigned to me</option>
              <option value="unassigned">Unassigned</option>
            </select>
          </label>
          <p className="ml-auto hidden text-[10px] text-slate-600 lg:block">Acknowledge records review; resolve closes the alert with optional notes. Assignment and alert checks are audited.</p>
        </div>
      </section>

      {items.length ? (
        <section aria-label="Alerts" className="deck-stagger grid gap-3 xl:grid-cols-2">
          {items.map((alert) => <AlertCard key={alert.id} alert={alert} currentUserId={currentUserId} />)}
        </section>
      ) : (
        <Panel eyebrow="Clear" title="Nothing waiting in this view">
          <div className="flex items-center gap-3">
            <span className="grid h-10 w-10 place-items-center rounded-full border border-emerald-400/20 bg-emerald-400/10 text-emerald-200"><CheckCircle2 size={18} aria-hidden="true" /></span>
            <div><p className="text-sm font-semibold text-slate-100">No alerts match these filters</p><p className="mt-1 text-xs text-slate-400">The persisted feed returned zero rows for this severity and status selection.</p></div>
          </div>
        </Panel>
      )}
    </div>
  );
}
