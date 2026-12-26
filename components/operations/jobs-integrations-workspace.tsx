"use client";

import Link from "next/link";
import { useMemo, useState } from "react";
import { Activity, Cpu, Database, Mail, MessageSquare, Radio, RefreshCw, Server, Workflow, Zap } from "lucide-react";

import { isEndpointMissing, useAdminResource } from "@/hooks/use-admin-resource";
import { DataFreshness, PageHeader, Panel, Segmented } from "@/components/intelligence/visuals";
import { ResourceState, StatusBadge } from "@/components/ui/primitives";
import { RelativeTime } from "@/components/ui/relative-time";
import type { IntelligenceMetric, IntegrationProbe } from "@/lib/api/phase4-schemas";
import { cn } from "@/lib/utils";

type BadgeTone = "neutral" | "info" | "warning" | "success" | "danger";

function probeTone(status: string): BadgeTone {
  if (status === "ok") return "success";
  if (status === "degraded") return "warning";
  if (status === "unavailable") return "danger";
  return "neutral";
}

function loopTone(status: string): BadgeTone {
  if (status === "ok") return "success";
  if (status === "stale") return "danger";
  if (status === "no_pass" || status === "unknown") return "warning";
  return "neutral";
}

function fmtNum(value: number | null | undefined): string {
  return typeof value === "number" && Number.isFinite(value) ? value.toLocaleString("en-KE") : "Unavailable";
}

function fmtMs(value: number | null | undefined): string {
  return typeof value === "number" && Number.isFinite(value) ? `${value.toLocaleString("en-KE", { maximumFractionDigits: 1 })} ms` : "—";
}

function fmtAge(seconds: number | null | undefined): string {
  if (seconds === null || seconds === undefined || !Number.isFinite(seconds)) return "—";
  if (seconds < 60) return `${Math.max(0, Math.round(seconds))}s ago`;
  if (seconds < 3600) return `${Math.floor(seconds / 60)}m ago`;
  if (seconds < 86400) return `${(seconds / 3600).toFixed(1)}h ago`;
  return `${(seconds / 86400).toFixed(1)}d ago`;
}

function formatMetricValue(metric: IntelligenceMetric): string {
  if (metric.value === null || metric.value === undefined) return "—";
  if (metric.unit === "percent") return `${metric.value}%`;
  if (metric.unit === "ms") return fmtMs(metric.value);
  if (metric.unit.includes("minor")) return `${metric.value.toLocaleString("en-KE")} minor`;
  return metric.value.toLocaleString("en-KE");
}

export function MetricMiniGrid({ metrics }: { metrics: IntelligenceMetric[] }) {
  if (!metrics.length) return <p className="text-xs text-slate-500">No metrics in this category yet.</p>;
  return (
    <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 xl:grid-cols-4">
      {metrics.map((metric) => {
        const unavailable = metric.available === false;
        return (
          <div key={metric.key} className="nx-inset p-3.5 text-xs" title={metric.definition}>
            <p className="text-[11px] font-medium text-slate-400">{metric.label}</p>
            {unavailable ? (
              <>
                <p className="mt-1.5 font-semibold text-amber-200">Unavailable</p>
                <p className="mt-1 text-[10px] leading-4 text-slate-500">{metric.unavailable_reason ?? "Not measured in this window."}</p>
              </>
            ) : (
              <>
                <p className="mt-1.5 font-display text-lg font-bold tabular-nums text-white">{formatMetricValue(metric)}</p>
                {metric.caption ? <p className="mt-1 text-[10px] text-slate-500">{metric.caption}</p> : null}
                {metric.previous !== null && metric.previous !== undefined ? (
                  <p className="mt-0.5 text-[10px] text-slate-500">Previous window: {metric.previous.toLocaleString("en-KE")}{metric.unit === "percent" ? "%" : ""}</p>
                ) : null}
              </>
            )}
          </div>
        );
      })}
    </div>
  );
}

const GROUP_META: Record<string, { title: string; icon: typeof Server }> = {
  database: { title: "Database connectivity", icon: Database },
  queue: { title: "Redis & worker broker", icon: Server },
  sms: { title: "SMS providers", icon: MessageSquare },
  email: { title: "Email providers", icon: Mail },
  push: { title: "Push notification services", icon: Radio },
  ai: { title: "Zeno AI providers", icon: Cpu },
};
const GROUP_ORDER = ["database", "queue", "sms", "email", "push", "ai", "other"];

function scalarMetrics(metrics: Record<string, unknown>): Array<[string, string | number | boolean]> {
  return Object.entries(metrics).filter((entry): entry is [string, string | number | boolean] => {
    const v = entry[1];
    return typeof v === "string" || typeof v === "number" || typeof v === "boolean";
  });
}

function ProbeCard({ probe }: { probe: IntegrationProbe }) {
  const scalar = scalarMetrics(probe.metrics).slice(0, 8);
  return (
    <article className="nx-inset flex flex-col gap-2.5 p-4 text-xs" data-testid={`probe-${probe.key}`}>
      <div className="flex flex-wrap items-start justify-between gap-2">
        <p className="font-semibold text-slate-100">{probe.name}</p>
        <StatusBadge tone={probeTone(probe.status)}>{probe.status}</StatusBadge>
      </div>
      <p className="text-[11px] leading-5 text-slate-300">{probe.detail}</p>
      <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-[10px] text-slate-500">
        <span>Probe: <code className="font-mono text-slate-400">{probe.probe}</code></span>
        <span>Latency: <strong className="font-mono text-slate-300">{probe.latency_ms !== null ? fmtMs(probe.latency_ms) : "—"}</strong></span>
      </div>
      {scalar.length ? (
        <dl className="grid grid-cols-2 gap-x-3 gap-y-1 border-t border-white/[0.05] pt-2 text-[10px]">
          {scalar.map(([key, value]) => (
            <div key={key} className="min-w-0">
              <dt className="truncate text-slate-500">{key.replaceAll("_", " ")}</dt>
              <dd className="truncate font-mono text-slate-200" title={String(value)}>{String(value)}</dd>
            </div>
          ))}
        </dl>
      ) : null}
      {probe.metrics.pool_scope === "this_process_only" ? (
        <p className="text-[10px] text-amber-200/80">Pool figures describe only the API process that answered this request.</p>
      ) : null}
      {probe.key === "push_browser" ? (
        <p className="text-[10px] text-slate-500">VAPID signing capability is local; actual browser delivery is tracked separately in the delivery ledger.</p>
      ) : null}
    </article>
  );
}

export function IntegrationHealthPanel({ showHeader = false }: { showHeader?: boolean }) {
  const [forceFresh, setForceFresh] = useState(false);
  const query = useMemo(() => (forceFresh ? new URLSearchParams({ fresh: "true" }) : undefined), [forceFresh]);
  const health = useAdminResource("integrationHealth", query);
  const data = health.data;

  async function onRunLive() {
    if (!forceFresh) setForceFresh(true);
    else await health.refetch();
  }

  const grouped = useMemo(() => {
    const map = new Map<string, IntegrationProbe[]>();
    for (const probe of data?.probes ?? []) {
      const list = map.get(probe.group) ?? [];
      list.push(probe);
      map.set(probe.group, list);
    }
    return GROUP_ORDER.filter((g) => map.has(g)).map((g) => ({ group: g, probes: map.get(g) ?? [] }));
  }, [data]);

  const summary = data?.summary;

  return (
    <div className="space-y-5">
      {showHeader ? (
        <PageHeader
          accent="cyan"
          eyebrow="System & Security"
          title="Integration health"
          description="Real read-only probes against PostgreSQL, Redis, SMS, email, mobile push, browser push and AI model providers. Never sends a message and never exposes keys."
          actions={
            <button type="button" onClick={() => void onRunLive()} disabled={health.isFetching} className="focus-ring inline-flex items-center gap-2 rounded-lg bg-[#8b75ff] px-3.5 py-2 text-xs font-semibold text-white hover:bg-[#7a64ee] disabled:opacity-50">
              <RefreshCw size={13} className={health.isFetching ? "animate-spin" : ""} aria-hidden="true" />
              Run live health checks now
            </button>
          }
        />
      ) : (
        <div className="flex flex-wrap items-center justify-between gap-3">
          <DataFreshness
            state={health.isLoading ? "loading" : health.isError ? "error" : "ready"}
            generatedAt={data?.generated_at}
            windowLabel={data ? (data.cached ? `server cache${typeof data.cache_age_seconds === "number" ? ` (${Math.round(data.cache_age_seconds)}s old)` : " (up to 20s)"}` : "fresh probe results") : undefined}
            source="GET /admin/health/integrations — real network/database probes"
          />
          <button
            type="button"
            onClick={() => void onRunLive()}
            disabled={health.isFetching}
            aria-label="Run live health checks now"
            className="focus-ring inline-flex items-center gap-2 rounded-lg bg-[#8b75ff] px-3.5 py-2 text-xs font-semibold text-white hover:bg-[#7a64ee] disabled:opacity-50"
          >
            <RefreshCw size={13} className={health.isFetching ? "animate-spin" : ""} aria-hidden="true" />
            {health.isFetching ? "Running health checks…" : "Run live health checks now"}
          </button>
        </div>
      )}

      {health.isLoading ? (
        <ResourceState state="loading" message="Probing database, Redis, SMS, email, push and AI providers…" />
      ) : health.isError ? (
        isEndpointMissing(health.error) ? (
          <ResourceState state="unavailable" message="Integration health probes need the upgraded BROKA API (GET /admin/health/integrations)." />
        ) : (
          <ResourceState
            state="error"
            message={health.error instanceof Error ? health.error.message : "Integration probes could not be completed."}
            action={<button type="button" onClick={() => void health.refetch()} className="focus-ring rounded-lg border border-white/10 px-3 py-1.5 text-xs text-slate-200">Retry</button>}
          />
        )
      ) : data ? (
        <>
          <section className="grid grid-cols-2 gap-3 sm:grid-cols-4" aria-label="Integration probe summary">
            <div className="nx-kpi-card nx-kpi-violet"><p className="text-[10px] font-semibold uppercase tracking-wider text-slate-500">Healthy</p><p className="mt-1 font-display text-2xl font-bold text-emerald-300">{summary?.ok ?? 0}</p></div>
            <div className="nx-kpi-card nx-kpi-violet"><p className="text-[10px] font-semibold uppercase tracking-wider text-slate-500">Degraded</p><p className="mt-1 font-display text-2xl font-bold text-amber-200">{summary?.degraded ?? 0}</p></div>
            <div className="nx-kpi-card nx-kpi-violet"><p className="text-[10px] font-semibold uppercase tracking-wider text-slate-500">Unavailable</p><p className="mt-1 font-display text-2xl font-bold text-rose-300">{summary?.unavailable ?? 0}</p></div>
            <div className="nx-kpi-card nx-kpi-violet"><p className="text-[10px] font-semibold uppercase tracking-wider text-slate-500">Unconfigured</p><p className="mt-1 font-display text-2xl font-bold text-slate-300">{summary?.unconfigured ?? 0}</p><p className="mt-1 text-[10px] text-slate-500">fallback mode / not required</p></div>
          </section>

          {grouped.map(({ group, probes }) => {
            const meta = GROUP_META[group] ?? { title: group, icon: Activity };
            const Icon = meta.icon;
            return (
              <section key={group} className="nx-panel space-y-4 p-5" aria-label={`${meta.title} probes`}>
                <h2 className="flex items-center gap-2 text-sm font-semibold text-white"><Icon size={15} className="text-[#a895ff]" aria-hidden="true" />{meta.title}</h2>
                <div className="grid grid-cols-1 gap-3 md:grid-cols-2 xl:grid-cols-3">
                  {probes.map((probe) => <ProbeCard key={probe.key} probe={probe} />)}
                </div>
              </section>
            );
          })}

          {data.notes.length ? (
            <div className="nx-panel space-y-1 p-4 text-xs text-slate-400">
              {data.notes.map((note) => <p key={note}>{note}</p>)}
            </div>
          ) : null}
        </>
      ) : null}
    </div>
  );
}

const WINDOW_OPTIONS = [
  { value: "24", label: "24 hours" },
  { value: "72", label: "72 hours" },
  { value: "168", label: "7 days" },
] as const;

export function JobsMonitoringPanel({ showHeader = false }: { showHeader?: boolean }) {
  const [windowValue, setWindowValue] = useState<(typeof WINDOW_OPTIONS)[number]["value"]>("24");
  const query = useMemo(() => new URLSearchParams({ window_hours: windowValue }), [windowValue]);
  const jobs = useAdminResource("operationsJobs", query);
  const data = jobs.data;

  const headerActions = (
    <div className="flex flex-wrap items-center gap-2">
      <Segmented label="Jobs monitoring window" value={windowValue} options={[...WINDOW_OPTIONS]} onChange={setWindowValue} />
      <button type="button" onClick={() => void jobs.refetch()} disabled={jobs.isFetching} className="focus-ring inline-flex items-center gap-1.5 rounded-lg border border-white/10 bg-white/[0.04] px-3 py-1.5 text-xs font-semibold text-slate-200 hover:bg-white/10 disabled:opacity-50">
        <RefreshCw size={13} className={jobs.isFetching ? "animate-spin" : ""} aria-hidden="true" />Refresh
      </button>
    </div>
  );

  return (
    <div className="space-y-5">
      {showHeader ? (
        <PageHeader
          accent="violet"
          eyebrow="System & Security"
          title="Background jobs & workers"
          description="Redis-backed ARQ queue backlog, scheduled background loops and their tasks, payment reconciliation processes and worker health — from durable multi-worker samples."
          icon={<Workflow size={14} />}
          actions={headerActions}
        />
      ) : (
        <div className="flex flex-wrap items-center justify-between gap-3">
          <DataFreshness
            state={jobs.isLoading ? "loading" : jobs.isError ? "error" : "ready"}
            generatedAt={data?.generated_at}
            windowLabel={`last ${windowValue}h`}
            source="GET /admin/operations/jobs — multi-worker ops_samples and live Redis ZCARD"
          />
          {headerActions}
        </div>
      )}

      {jobs.isLoading ? (
        <ResourceState state="loading" message="Loading background loops, tasks and queue backlogs…" />
      ) : jobs.isError ? (
        isEndpointMissing(jobs.error) ? (
          <ResourceState state="unavailable" message="Background job monitoring needs the upgraded BROKA API (GET /admin/operations/jobs)." />
        ) : (
          <ResourceState
            state="error"
            message={jobs.error instanceof Error ? jobs.error.message : "Background jobs could not be loaded."}
            action={<button type="button" onClick={() => void jobs.refetch()} className="focus-ring rounded-lg border border-white/10 px-3 py-1.5 text-xs text-slate-200">Retry</button>}
          />
        )
      ) : data ? (
        <>
          <section className="nx-panel space-y-3 p-5" aria-label="ARQ Redis queue backlog">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <h2 className="flex items-center gap-2 text-sm font-semibold text-white"><Zap size={15} className="text-[#55ddf2]" aria-hidden="true" />Redis-backed worker queue (ARQ)</h2>
              <div className="flex flex-wrap items-center gap-2">
                <StatusBadge tone={data.arq.backend === "redis" ? "info" : "neutral"}>{data.arq.backend}</StatusBadge>
                <StatusBadge tone={data.arq.reachable ? "success" : "danger"}>{data.arq.reachable ? "Redis reachable" : "Redis unreachable"}</StatusBadge>
              </div>
            </div>
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
              <div className="nx-inset p-3 text-xs">
                <p className="text-[10px] font-bold uppercase tracking-wider text-slate-400">Queue backlog ({data.arq.queue_key})</p>
                <p className="mt-1 font-display text-2xl font-bold tabular-nums text-white">{data.arq.backlog !== null ? fmtNum(data.arq.backlog) : "Unavailable"}</p>
              </div>
              <div className="nx-inset p-3 text-xs">
                <p className="text-[10px] font-bold uppercase tracking-wider text-slate-400">Redis latency</p>
                <p className="mt-1 font-display text-2xl font-bold tabular-nums text-white">{fmtMs(data.arq.latency_ms)}</p>
              </div>
              <div className="nx-inset p-3 text-xs">
                <p className="text-[10px] font-bold uppercase tracking-wider text-slate-400">Samples in window</p>
                <p className="mt-1 font-display text-2xl font-bold tabular-nums text-white">{data.coverage ? fmtNum(data.coverage.samples) : "—"}</p>
                {data.coverage?.sampling_started_at ? <p className="mt-1 text-[10px] text-slate-500">Sampling since {data.coverage.sampling_started_at.slice(0, 10)}</p> : null}
              </div>
            </div>
            <p className="text-xs text-slate-400">{data.arq.note}</p>
            {data.arq.error_type ? <p className="text-xs text-rose-300">Last Redis error type: <code className="font-mono">{data.arq.error_type}</code> (exception class only; connection strings never shown)</p> : null}
          </section>

          <Panel
            id="background-loops"
            eyebrow="Scheduled loops"
            title="Background loops & last execution"
            description="Loops are merged from the newest sample of each reporting process. Pass and task failure counts come from durable counters summed across all workers in the window."
          >
            <div className="overflow-x-auto">
              <table className="w-full min-w-[960px] text-left text-xs">
                <thead>
                  <tr className="border-b border-white/[0.08] text-[10px] uppercase tracking-[0.1em] text-slate-500">
                    <th className="px-3 py-2">Loop</th>
                    <th className="px-3 py-2">Health</th>
                    <th className="px-3 py-2 text-right">Interval</th>
                    <th className="px-3 py-2">Last pass finished</th>
                    <th className="px-3 py-2 text-right">Pass duration</th>
                    <th className="px-3 py-2 text-right">Passes (window)</th>
                    <th className="px-3 py-2 text-right">Task failures (window)</th>
                    <th className="px-3 py-2">Failing tasks</th>
                  </tr>
                </thead>
                <tbody>
                  {data.loops.map((loop) => {
                    const taskFailTotal = loop.failing_tasks.reduce((sum, item) => sum + item.count, 0);
                    return (
                      <tr key={loop.name} className="border-b border-white/[0.04] hover:bg-white/[0.02]">
                        <td className="px-3 py-2.5">
                          <p className="font-medium text-slate-100">{loop.label}</p>
                          <p className="font-mono text-[10px] text-slate-500">{loop.name}</p>
                        </td>
                        <td className="px-3 py-2.5"><StatusBadge tone={loopTone(loop.status)}>{loop.status.replaceAll("_", " ")}</StatusBadge></td>
                        <td className="px-3 py-2.5 text-right font-mono text-slate-300">{loop.interval_seconds !== null ? `${loop.interval_seconds}s` : "—"}</td>
                        <td className="px-3 py-2.5 text-slate-300">
                          {loop.last_pass_finished_at ? (
                            <span>{fmtAge(loop.last_pass_age_seconds)} <span className="text-[10px] text-slate-500">(<RelativeTime iso={loop.last_pass_finished_at} />)</span></span>
                          ) : "Never recorded"}
                        </td>
                        <td className="px-3 py-2.5 text-right font-mono text-slate-300">{fmtMs(loop.last_pass_ms)}</td>
                        <td className="px-3 py-2.5 text-right font-mono text-slate-200">{fmtNum(loop.passes)}</td>
                        <td className={cn("px-3 py-2.5 text-right font-mono font-semibold", taskFailTotal > 0 ? "text-rose-300" : "text-slate-200")}>
                          {fmtNum(taskFailTotal)}
                          {loop.failures > 0 ? <span className="block text-[10px] font-normal text-amber-200/80">{loop.failures} pass error{loop.failures === 1 ? "" : "s"}</span> : null}
                        </td>
                        <td className="max-w-[260px] px-3 py-2.5">
                          {loop.failing_tasks.length ? (
                            <div className="flex flex-wrap gap-1">
                              {loop.failing_tasks.map((t) => <span key={t.task} className="rounded border border-rose-400/20 bg-rose-400/[0.07] px-1.5 py-0.5 text-[10px] text-rose-200">{t.task}: {t.count}</span>)}
                            </div>
                          ) : <span className="text-slate-500">None</span>}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </Panel>

          <Panel
            id="scheduled-tasks"
            eyebrow="Task detail"
            title="Scheduled task failures & processing latency"
            description="window_failures sums durable ops_samples counters over the selected window. Average and last durations are process-cumulative timings from the latest reporting worker instances since start, labelled explicitly."
            actions={<Link href="/audit-logs" className="focus-ring rounded-lg border border-white/10 bg-white/[0.04] px-3 py-1.5 text-xs font-semibold text-slate-200 hover:bg-white/10">Open audit &amp; event logs</Link>}
          >
            {data.tasks.length === 0 ? (
              <p className="text-xs text-slate-400">No task timing or failure records are available in this window yet.</p>
            ) : (
              <>
                <p className="mb-2 text-[11px] text-slate-500 lg:hidden">Swipe horizontally to inspect all columns →</p>
                <div className="overflow-x-auto">
                  <table className="w-full min-w-[980px] text-left text-xs">
                    <thead>
                      <tr className="border-b border-white/[0.08] text-[10px] uppercase tracking-[0.1em] text-slate-500">
                        <th className="px-3 py-2">Loop / Task</th>
                        <th className="px-3 py-2">Status</th>
                        <th className="px-3 py-2 text-right">Window failures</th>
                        <th className="px-3 py-2 text-right">Last duration</th>
                        <th className="px-3 py-2 text-right">Avg duration (process-cum.)</th>
                        <th className="px-3 py-2">Last failure time</th>
                        <th className="px-3 py-2">Last failure type</th>
                        <th className="px-3 py-2 text-right">Calls (process-cum.)</th>
                      </tr>
                    </thead>
                    <tbody>
                      {data.tasks.map((task) => (
                        <tr key={`${task.loop}:${task.task}`} className="border-b border-white/[0.04] hover:bg-white/[0.02]">
                          <td className="px-3 py-2.5">
                            <p className="font-medium text-slate-100">{task.task}</p>
                            <p className="font-mono text-[10px] text-slate-500">{task.loop}</p>
                          </td>
                          <td className="px-3 py-2.5">
                            <StatusBadge tone={task.status === "failing_recently" ? "danger" : task.status === "ok" ? "success" : "neutral"}>
                              {task.status.replaceAll("_", " ")}
                            </StatusBadge>
                          </td>
                          <td className={cn("px-3 py-2.5 text-right font-mono font-semibold", task.window_failures > 0 ? "text-rose-300" : "text-slate-200")}>{fmtNum(task.window_failures)}</td>
                          <td className="px-3 py-2.5 text-right font-mono text-slate-300">{fmtMs(task.last_ms)}</td>
                          <td className="px-3 py-2.5 text-right font-mono text-slate-300">{fmtMs(task.avg_ms_process_cumulative)}</td>
                          <td className="px-3 py-2.5 text-slate-300">{task.last_failure_at ? <RelativeTime iso={task.last_failure_at} /> : "—"}</td>
                          <td className="px-3 py-2.5 font-mono text-[11px] text-slate-300">{task.last_failure_type || "—"}</td>
                          <td className="px-3 py-2.5 text-right font-mono text-slate-300">{task.process_cumulative.calls !== null && task.process_cumulative.calls !== undefined ? fmtNum(task.process_cumulative.calls) : "—"}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </>
            )}
          </Panel>

          <Panel
            id="logical-queues"
            eyebrow="In-process queues"
            title="In-process logical queues"
            description={data.queues_note}
          >
            {data.queues.length === 0 ? (
              <p className="text-xs text-slate-400">No in-process queue activity recorded in this window.</p>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full min-w-[600px] text-left text-xs">
                  <thead>
                    <tr className="border-b border-white/[0.08] text-[10px] uppercase tracking-[0.1em] text-slate-500">
                      <th className="px-3 py-2">Queue</th>
                      <th className="px-3 py-2 text-right">Current depth</th>
                      <th className="px-3 py-2 text-right">Processed (window)</th>
                      <th className="px-3 py-2 text-right">Failed (window)</th>
                      <th className="px-3 py-2 text-right">Dropped full (window)</th>
                    </tr>
                  </thead>
                  <tbody>
                    {data.queues.map((q) => (
                      <tr key={q.name} className="border-b border-white/[0.04]">
                        <td className="px-3 py-2.5 font-medium text-slate-100">{q.name}</td>
                        <td className="px-3 py-2.5 text-right font-mono text-white">{q.depth !== null ? fmtNum(q.depth) : "—"}</td>
                        <td className="px-3 py-2.5 text-right font-mono text-slate-300">{fmtNum(q.done)}</td>
                        <td className="px-3 py-2.5 text-right font-mono text-rose-200">{fmtNum(q.failed)}</td>
                        <td className="px-3 py-2.5 text-right font-mono text-amber-200">{fmtNum(q.dropped)}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </Panel>

          <div className="space-y-5">
            <Panel id="payment-processes" eyebrow="Payments" title="Payment-related background processes" description={data.payment_processes.reconciliation_loop}>
              <MetricMiniGrid metrics={data.payment_processes.metrics} />
            </Panel>
            <div className="grid gap-5 xl:grid-cols-2">
              <Panel id="notification-worker-metrics" eyebrow="Notification workers" title="Notification worker metrics">
                <MetricMiniGrid metrics={data.notification_metrics} />
              </Panel>
              <Panel id="jobs-database-metrics" eyebrow="Database" title="Database metrics">
                <MetricMiniGrid metrics={data.database_metrics} />
              </Panel>
            </div>
          </div>
        </>
      ) : null}
    </div>
  );
}
