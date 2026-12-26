"use client";

import Link from "next/link";
import { useEffect, useMemo, useState, type ReactNode } from "react";
import { AlertTriangle, Camera, Lock } from "lucide-react";

import { isEndpointMissing, useAdminResource } from "@/hooks/use-admin-resource";
import { useCaptureSnapshot } from "@/hooks/use-phase4";
import { AdminRequestError } from "@/hooks/use-admin-resource";
import { DataFreshness, Panel, Segmented } from "@/components/intelligence/visuals";
import { ResourceState, StatusBadge } from "@/components/ui/primitives";
import type {
  HistoricalSeries,
  IntelligenceHistorical,
  IntelligenceMetric,
  IntelligenceWorkspace,
} from "@/lib/api/phase4-schemas";
import { cn } from "@/lib/utils";

export type IntelligenceSectionTab = "users" | "commerce" | "marketplace" | "financial" | "zeno" | "operational" | "historical";

const SECTION_TABS: Array<{ value: IntelligenceSectionTab; label: string }> = [
  { value: "users", label: "A. Users" },
  { value: "commerce", label: "B. Commerce" },
  { value: "marketplace", label: "C. Marketplace" },
  { value: "financial", label: "D. Financial" },
  { value: "zeno", label: "E. Zeno AI" },
  { value: "operational", label: "F. Operational" },
  { value: "historical", label: "Historical trends" },
];

const DAY_OPTIONS = [
  { value: "7", label: "7 days" },
  { value: "30", label: "30 days" },
  { value: "90", label: "90 days" },
  { value: "180", label: "180 days" },
] as const;

type WindowDays = (typeof DAY_OPTIONS)[number]["value"];

function isSectionTab(value: string | undefined): value is IntelligenceSectionTab {
  return SECTION_TABS.some((t) => t.value === value);
}

function formatMinor(value: number, unit: string): string {
  const m = /^([A-Z]{3})/.exec(unit);
  if (m) return `${m[1]} ${(value / 100).toLocaleString("en-KE", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
  return `${value.toLocaleString("en-KE")} minor units`;
}

function formatMetricValue(metric: IntelligenceMetric): string | null {
  if (metric.value === null || metric.value === undefined) return null;
  if (metric.unit === "percent") return `${metric.value.toLocaleString("en-KE")}%`;
  if (metric.unit === "ms") return `${metric.value.toLocaleString("en-KE", { maximumFractionDigits: 1 })} ms`;
  if (metric.key.endsWith("_minor") || metric.unit.includes("minor")) return formatMinor(metric.value, metric.unit);
  return metric.value.toLocaleString("en-KE");
}

function formatPreviousValue(metric: IntelligenceMetric): string {
  if (metric.previous === null || metric.previous === undefined) return "—";
  if (metric.unit === "percent") return `${metric.previous}%`;
  if (metric.unit === "ms") return `${metric.previous} ms`;
  if (metric.key.endsWith("_minor") || metric.unit.includes("minor")) return formatMinor(metric.previous, metric.unit);
  return metric.previous.toLocaleString("en-KE");
}

export function MetricCard({ metric }: { metric: IntelligenceMetric }) {
  const unavailable = metric.available === false;
  const display = unavailable ? null : formatMetricValue(metric);
  const showPrevious = !unavailable && metric.previous !== null && metric.previous !== undefined;

  return (
    <div className="nx-inset flex flex-col gap-1.5 p-3.5 text-xs" data-testid={`intel-metric-${metric.key}`} title={metric.definition}>
      <div className="flex items-start justify-between gap-2">
        <p className="text-[11px] font-medium leading-4 text-slate-300">{metric.label}</p>
        {metric.href && metric.href.startsWith("/") ? (
          <Link href={metric.href} className="focus-ring shrink-0 text-[10px] font-semibold text-[#a895ff] hover:text-[#ded8ff]" aria-label={`Open ${metric.label}`}>↗</Link>
        ) : null}
      </div>
      {unavailable ? (
        <div className="mt-1">
          <StatusBadge tone="warning">Unavailable</StatusBadge>
          <p className="mt-1.5 text-[10px] leading-4 text-slate-500">{metric.unavailable_reason || "This figure is not available for the current window."}</p>
        </div>
      ) : display !== null ? (
        <>
          <p className="mt-0.5 font-display text-xl font-bold tabular-nums text-white">{display}</p>
          {showPrevious ? (
            <p className="text-[10px] text-slate-500">
              Prev: <span className="font-mono text-slate-400">{formatPreviousValue(metric)}</span>
              {metric.delta !== null && metric.delta !== undefined ? (
                <span className="ml-1.5 text-slate-400">
                  ({metric.delta > 0 ? "+" : ""}{metric.unit === "percent" ? `${metric.delta} pts` : metric.delta.toLocaleString("en-KE")})
                </span>
              ) : null}
            </p>
          ) : null}
          {metric.caption ? <p className="text-[10px] leading-4 text-slate-500">{metric.caption}</p> : null}
        </>
      ) : (
        <div className="mt-1">
          <p className="font-display text-base font-semibold text-slate-400">No measured figure</p>
          <p className="mt-1 text-[10px] leading-4 text-slate-500">{metric.caption || "No records to measure in this window (not zero)."}</p>
        </div>
      )}
    </div>
  );
}

function MetricGrid({ metrics }: { metrics: IntelligenceMetric[] }) {
  return (
    <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 xl:grid-cols-4">
      {metrics.map((m) => <MetricCard key={m.key} metric={m} />)}
    </div>
  );
}

/**
 * Line chart drawn on a fixed viewBox. Null points are NEVER plotted at zero:
 * they break the polyline, leaving an honest unmeasured gap on the chart.
 */
export function NullGapLineChart({
  points,
  label,
  stroke = "#55ddf2",
  unitLabel = "",
}: {
  points: Array<{ date: string; value: number | null }>;
  label: string;
  stroke?: string;
  unitLabel?: string;
}) {
  const measured = points.filter((p): p is { date: string; value: number } => p.value !== null);
  if (!points.length || measured.length === 0) {
    return (
      <div className="nx-inset flex h-36 items-center justify-center p-4 text-center text-xs text-slate-400">
        No measured values in this window yet (pre-coverage or unrecorded days are not drawn as zero).
      </div>
    );
  }
  const W = 720;
  const H = 190;
  const padL = 48;
  const padR = 16;
  const padT = 16;
  const padB = 30;
  const values = measured.map((p) => p.value);
  let min = Math.min(...values);
  let max = Math.max(...values);
  if (min === max) {
    min = min === 0 ? -1 : min * 0.9;
    max = max === 0 ? 1 : max * 1.1;
  } else {
    const pad = (max - min) * 0.1;
    min -= pad;
    max += pad;
  }
  const n = points.length;
  const xFor = (i: number) => (n === 1 ? W / 2 : padL + (i / (n - 1)) * (W - padL - padR));
  const yFor = (v: number) => padT + (1 - (v - min) / (max - min)) * (H - padT - padB);

  let d = "";
  let penDown = false;
  points.forEach((p, i) => {
    if (p.value === null) {
      penDown = false;
      return;
    }
    d += `${penDown ? "L" : "M"}${xFor(i).toFixed(1)},${yFor(p.value).toFixed(1)} `;
    penDown = true;
  });

  return (
    <figure className="nx-inset p-3" data-testid={`chart-${label.replace(/\W+/g, "-").toLowerCase()}`}>
      <svg viewBox={`0 0 ${W} ${H}`} role="img" aria-label={label} className="h-44 w-full">
        <title>{label}</title>
        <line x1={padL} y1={padT} x2={padL} y2={H - padB} stroke="rgba(255,255,255,0.12)" strokeWidth={1} />
        <line x1={padL} y1={H - padB} x2={W - padR} y2={H - padB} stroke="rgba(255,255,255,0.12)" strokeWidth={1} />
        <text x={4} y={yFor(max) + 4} fontSize={10} fill="#94a3b8">{max.toFixed(max < 10 && max > -10 ? 1 : 0)}</text>
        <text x={4} y={yFor(min) + 4} fontSize={10} fill="#94a3b8">{min.toFixed(min < 10 && min > -10 ? 1 : 0)}</text>
        <text x={padL} y={H - 8} fontSize={10} fill="#64748b">{points[0]?.date}</text>
        <text x={W - padR - 68} y={H - 8} fontSize={10} fill="#64748b">{points[points.length - 1]?.date}</text>
        <path d={d.trim()} fill="none" stroke={stroke} strokeWidth={2.2} strokeLinejoin="round" strokeLinecap="round" />
        {points.map((p, i) =>
          p.value !== null ? (
            <circle key={p.date} cx={xFor(i)} cy={yFor(p.value)} r={2.6} fill={stroke}>
              <title>{`${p.date}: ${p.value}${unitLabel}`}</title>
            </circle>
          ) : null,
        )}
      </svg>
      <figcaption className="mt-1 text-[10px] text-slate-500">
        {unitLabel ? `${unitLabel} · ` : ""}Measured points: {measured.length} of {points.length} days. Gaps are unmeasured days — never zeros.
      </figcaption>
    </figure>
  );
}

function CoverageBadge({ label, date }: { label: string; date: string | null }) {
  return (
    <span className="inline-flex flex-wrap items-center gap-1 rounded-lg border border-white/10 bg-white/[0.03] px-2.5 py-1 text-[11px] text-slate-300">
      <span className="text-slate-500">{label}:</span>
      <strong className={date ? "text-cyan-200" : "text-amber-200"}>{date || "not started (no records yet)"}</strong>
    </span>
  );
}

function SimpleTable({ headers, rows, caption }: { headers: string[]; rows: Array<Array<ReactNode>>; caption?: string }) {
  if (!rows.length) return <p className="text-xs text-slate-500">No rows in this window.</p>;
  return (
    <div className="overflow-x-auto">
      {caption ? <p className="mb-2 text-[11px] text-slate-500">{caption}</p> : null}
      <p className="mb-1 text-[10px] text-slate-600 lg:hidden">Swipe horizontally to see all columns →</p>
      <table className="w-full min-w-[560px] text-left text-xs">
        <thead>
          <tr className="border-b border-white/[0.08] text-[10px] uppercase tracking-[0.1em] text-slate-500">
            {headers.map((h) => <th key={h} className="px-3 py-2 font-semibold">{h}</th>)}
          </tr>
        </thead>
        <tbody>
          {rows.map((cells, i) => (
            <tr key={i} className="border-b border-white/[0.04] hover:bg-white/[0.02]">
              {cells.map((cell, j) => <td key={j} className="px-3 py-2.5 align-top text-slate-300">{cell}</td>)}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

function ListingBoardTable({ rows, mode }: { rows: Array<Record<string, unknown>>; mode: "popular" | "growing" | "contacted" | "saved" }) {
  return (
    <SimpleTable
      headers={["Listing", "Category", "Viewers", mode === "growing" ? "Score change" : mode === "contacted" ? "Buyers contacted" : mode === "saved" ? "Savers" : "Score"]}
      rows={rows.map((r) => [
        <span key="n" className="font-medium text-slate-100">{typeof r.name === "string" && r.name ? r.name : "Listing"}</span>,
        String(r.category ?? "—"),
        String(typeof r.viewers === "number" ? r.viewers.toLocaleString("en-KE") : "—"),
        mode === "growing"
          ? `${typeof r.score === "number" ? r.score.toFixed(1) : "—"} (${typeof r.growth_pct === "number" ? `+${r.growth_pct}%` : "—"} vs ${typeof r.previous_score === "number" ? r.previous_score.toFixed(1) : "—"})`
          : mode === "contacted"
            ? String(typeof r.contacters === "number" ? r.contacters : "—")
            : mode === "saved"
              ? String(typeof r.savers === "number" ? r.savers : "—")
              : String(typeof r.score === "number" ? r.score.toFixed(1) : "—"),
      ])}
    />
  );
}

function pctOrDash(v: number | null | undefined): string {
  return v === null || v === undefined ? "—" : `${v}%`;
}

function QueryRowsTable({ rows, showPrevious = false }: { rows: Array<{ term: string; searches: number; zero_result_searches: number; zero_result_rate: number | null; avg_results: number | null; previous_searches?: number | null }>; showPrevious?: boolean }) {
  return (
    <SimpleTable
      headers={showPrevious ? ["Search term", "Searches", "Previous window", "Avg results"] : ["Search term", "Searches", "Zero-result searches", "Zero-result rate"]}
      rows={rows.map((r) => showPrevious
        ? [
            <span key="t" className="font-medium text-slate-100">{r.term}</span>,
            r.searches.toLocaleString("en-KE"),
            r.previous_searches === null || r.previous_searches === undefined ? "—" : r.previous_searches.toLocaleString("en-KE"),
            r.avg_results !== null ? r.avg_results : "—",
          ]
        : [
            <span key="t" className="font-medium text-slate-100">{r.term}</span>,
            r.searches.toLocaleString("en-KE"),
            r.zero_result_searches.toLocaleString("en-KE"),
            pctOrDash(r.zero_result_rate),
          ])}
    />
  );
}

// ── A–F section panels ────────────────────────────────────────────────────────

function UsersPanel({ section }: { section: IntelligenceWorkspace["by_key"]["users"] }) {
  return (
    <div className="space-y-5">
      <MetricGrid metrics={section.metrics} />
      <Panel
        eyebrow="Activity trend"
        title="Daily active users over time"
        description="Distinct users active each day from user_activity_days (never process memory). Days before activity tracking began are unmeasured gaps."
        actions={<CoverageBadge label="Activity coverage began" date={section.activity_coverage_started_on} />}
      >
        <NullGapLineChart points={section.activity_trend} label="Daily active users trend" unitLabel=" active users" />
      </Panel>
      <Panel
        eyebrow="Cohort retention"
        title="Registration cohort retention"
        description="Only mature cohorts after activity tracking coverage are scored. Unmatured horizons show — (not scored), never 0%."
        actions={<CoverageBadge label="Coverage began" date={section.retention.coverage_started_on} />}
      >
        <SimpleTable
          headers={["Signup cohort (UTC date)", "Registered", "Day-1 retained", "Day-1 %", "Day-7 %", "Day-30 %"]}
          rows={section.retention.cohorts.map((c) => [
            c.cohort_date,
            c.registered.toLocaleString("en-KE"),
            c.d1_retained === null || c.d1_retained === undefined ? "—" : String(c.d1_retained),
            pctOrDash(c.d1_pct),
            pctOrDash(c.d7_pct),
            pctOrDash(c.d30_pct),
          ])}
          caption={section.retention.scored_window_note}
        />
      </Panel>
    </div>
  );
}

function CommercePanel({ section }: { section: IntelligenceWorkspace["by_key"]["commerce"] }) {
  return (
    <div className="space-y-5">
      <MetricGrid metrics={section.metrics} />
      <Panel eyebrow="Seller rankings" title="Store performance rankings" description={section.store_rankings_currency_note}>
        <SimpleTable
          headers={["Store", "Status", "Order requests", "Completed (cohort)", "Completed value (minor units)"]}
          rows={section.store_rankings.map((s) => [
            <span key="s" className="font-medium text-slate-100">{s.store_name}</span>,
            <StatusBadge key="b" tone={s.admin_status === "active" ? "success" : "warning"}>{s.admin_status ?? "unknown"}</StatusBadge>,
            s.orders_created_in_window.toLocaleString("en-KE"),
            s.completed_from_cohort.toLocaleString("en-KE"),
            `${s.completed_value_minor.toLocaleString("en-KE")} minor`,
          ])}
        />
      </Panel>
      <Panel eyebrow="Live supply" title="Available listings by category right now" description="Live snapshot of orderable supply — not a historical average.">
        <div className="flex flex-wrap gap-2 text-xs">
          {Object.entries(section.category_supply_snapshot).slice(0, 20).map(([cat, count]) => (
            <span key={cat} className="rounded-lg border border-white/10 bg-white/[0.03] px-2.5 py-1.5 text-slate-300">{cat}: <strong className="font-mono text-white">{count.toLocaleString("en-KE")}</strong></span>
          ))}
          {Object.keys(section.category_supply_snapshot).length === 0 ? <p className="text-slate-500">No available listings right now.</p> : null}
        </div>
      </Panel>
    </div>
  );
}

function MarketplacePanel({ section }: { section: IntelligenceWorkspace["by_key"]["marketplace"] }) {
  const [listingBoard, setListingBoard] = useState<"popular" | "growing" | "contacted" | "saved">("popular");
  const st = section.search_trends;
  const sf = section.search_failures;

  return (
    <div className="space-y-5">
      <Panel
        eyebrow="Search intelligence"
        title="Search trends & search failures"
        description="First-page marketplace searches (offset=0) excluding seller/store catalogue views. Queries containing contact details, phone numbers, URLs or emails are never stored."
        actions={<CoverageBadge label="Search analytics measured since" date={st.coverage_started_on} />}
      >
        {!st.available ? (
          <div className="rounded-xl border border-amber-300/20 bg-amber-300/[0.05] p-4 text-xs text-amber-100" data-testid="search-not-collected">
            <p className="font-semibold">Search analytics not yet collected</p>
            <p className="mt-1 text-amber-100/80">
              No first-page marketplace searches have been recorded in search_daily_stats yet. Top search terms and zero-result failure rates are shown as unavailable — never as 0%.
            </p>
          </div>
        ) : (
          <div className="space-y-4">
            <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
              <div className="nx-inset p-3 text-xs"><p className="text-slate-400">Recorded searches</p><p className="mt-1 font-display text-xl font-bold text-white">{st.total_searches?.toLocaleString("en-KE") ?? "—"}</p></div>
              <div className="nx-inset p-3 text-xs"><p className="text-slate-400">Previous window searches</p><p className="mt-1 font-display text-xl font-bold text-white">{st.previous_searches?.toLocaleString("en-KE") ?? "—"}</p></div>
              <div className="nx-inset p-3 text-xs"><p className="text-slate-400">Zero-result searches</p><p className="mt-1 font-display text-xl font-bold text-amber-200">{sf.zero_result_searches?.toLocaleString("en-KE") ?? "—"}</p></div>
              <div className="nx-inset p-3 text-xs"><p className="text-slate-400">Zero-result failure rate</p><p className="mt-1 font-display text-xl font-bold text-amber-200">{pctOrDash(st.zero_result_rate_pct)}</p></div>
            </div>
            <div className="grid gap-5 xl:grid-cols-2">
              <div>
                <h4 className="mb-2 text-xs font-semibold text-slate-200">Top search queries</h4>
                <QueryRowsTable rows={st.top_queries} />
              </div>
              <div>
                <h4 className="mb-2 text-xs font-semibold text-amber-200">Search failures (zero-result queries)</h4>
                <QueryRowsTable rows={sf.top_zero_result_queries.length ? sf.top_zero_result_queries : st.zero_result_queries} />
              </div>
            </div>
            {st.categories.length ? (
              <div>
                <h4 className="mb-2 text-xs font-semibold text-slate-200">Category search trends</h4>
                <QueryRowsTable rows={st.categories} showPrevious />
              </div>
            ) : null}
          </div>
        )}
      </Panel>

      <div className="grid gap-5 xl:grid-cols-2">
        <Panel eyebrow="Category demand vs supply" title="Demand versus available supply" description="Demand is buyer signals in the window; supply_live is what buyers can see right now. Live supply is not compared to past windows.">
          <SimpleTable
            headers={["Category", "Demand", "Prev. demand", "Live supply", "Demand / listing"]}
            rows={section.category_demand.map((c) => [
              <span key="l" className="font-medium text-slate-100">{c.label ?? c.key ?? "—"}</span>,
              String(c.demand ?? 0),
              c.demand_previous === undefined ? "—" : String(c.demand_previous),
              String(c.supply_live ?? 0),
              c.demand_per_listing !== null && c.demand_per_listing !== undefined ? c.demand_per_listing.toFixed(2) : "—",
            ])}
          />
        </Panel>
        <Panel eyebrow="Geographic demand" title="County-level demand" description="Demand is grouped by where the listing is located; buyer locations finer than county are never used.">
          <SimpleTable
            headers={["County", "Buyer threads", "Prev. threads", "Change", "Live listings"]}
            rows={section.county_demand.map((c) => [
              <span key="l" className="font-medium text-slate-100">{c.label ?? c.key ?? "—"}</span>,
              String(c.buyer_threads ?? 0),
              String(c.buyer_threads_previous ?? "—"),
              pctOrDash(c.buyer_threads_change_pct),
              String(c.supply_live ?? 0),
            ])}
          />
        </Panel>
      </div>

      <Panel
        eyebrow="Listing leaders"
        title="Popular, fast-growing, contacted & saved listings"
        description={section.ranking_formula || "Ranked from durable listing engagement records."}
        actions={
          <div role="group" aria-label="Listing ranking board" className="flex flex-wrap gap-1.5">
            {([
              ["popular", "Popular"],
              ["growing", "Fast-growing"],
              ["contacted", "Most contacted"],
              ["saved", "Most saved"],
            ] as const).map(([key, label]) => (
              <button
                key={key}
                type="button"
                aria-pressed={listingBoard === key}
                onClick={() => setListingBoard(key)}
                className={cn("focus-ring rounded-lg border px-2.5 py-1 text-xs font-semibold", listingBoard === key ? "border-[#8b75ff]/60 bg-[#8b75ff]/15 text-white" : "border-white/10 text-slate-400 hover:text-white")}
              >
                {label}
              </button>
            ))}
          </div>
        }
      >
        {listingBoard === "popular" ? <ListingBoardTable rows={section.popular_listings} mode="popular" /> : null}
        {listingBoard === "growing" ? <ListingBoardTable rows={section.fast_growing_listings} mode="growing" /> : null}
        {listingBoard === "contacted" ? <ListingBoardTable rows={section.most_contacted_listings} mode="contacted" /> : null}
        {listingBoard === "saved" ? <ListingBoardTable rows={section.most_saved_listings} mode="saved" /> : null}
      </Panel>

      <Panel eyebrow="Discovery mix" title="Organic versus featured listing performance" description="Grouped by each listing's current is_featured flag (historical flag changes are not reconstructed).">
        <SimpleTable
          headers={["Group", "Active listings now", "Views in window", "Avg views / active listing"]}
          rows={section.organic_vs_featured.map((o) => [
            o.group,
            o.active_listings_now.toLocaleString("en-KE"),
            o.listing_views_in_window.toLocaleString("en-KE"),
            o.avg_views_per_active_listing !== null ? o.avg_views_per_active_listing.toFixed(2) : "—",
          ])}
        />
      </Panel>
    </div>
  );
}

function incomeStreamSummary(item: unknown): string | null {
  if (!item || typeof item !== "object") return null;
  const obj = item as Record<string, unknown>;
  const label = obj.label ?? obj.name ?? obj.key ?? obj.stream ?? obj.kind;
  const total = obj.total_minor ?? obj.amount_minor ?? obj.net_minor ?? obj.gross_minor;
  if (label === undefined && total === undefined) return null;
  const value = typeof total === "number" ? `KES ${(total / 100).toLocaleString("en-KE", { minimumFractionDigits: 2 })}` : "";
  return `${String(label ?? "Stream")}${value ? ` — ${value}` : ""}`;
}

function FinancialPanel({ section }: { section: IntelligenceWorkspace["by_key"]["financial"] }) {
  const finMetric = (key: string) => section.metrics.find((m) => m.key === key);
  const revMetric = finMetric("recognised_revenue_minor");
  const actualMetric = finMetric("actual_operating_expenditure_minor");
  const estMetric = finMetric("estimated_operating_expenditure_minor");
  const otherMetrics = section.metrics.filter((m) => !["recognised_revenue_minor", "actual_operating_expenditure_minor", "estimated_operating_expenditure_minor"].includes(m.key));
  const esc = section.external_escrow;

  return (
    <div className="space-y-5">
      {!section.can_view_financial_records ? (
        <div className="flex items-start gap-3 rounded-xl border border-amber-300/25 bg-amber-300/[0.06] p-4 text-xs text-amber-100" data-testid="financial-permission-notice">
          <Lock size={16} className="mt-0.5 shrink-0" aria-hidden="true" />
          <div>
            <p className="font-semibold">Recognised revenue &amp; ledger reconciliation withheld</p>
            <p className="mt-1 text-amber-100/85">
              Your administrator role can see platform expenditure and operational payment metrics, but recognised BROKA revenue and ledger trial-balance checks require the <code className="font-mono">can_view_financial_records</code> permission. They are never approximated here.
            </p>
          </div>
        </div>
      ) : null}

      <div className="grid gap-4 lg:grid-cols-3">
        <Panel eyebrow="Stream 1 · Recognised revenue" title="Recognised BROKA revenue" description="Only money BROKA earned (fees, boosts, subscriptions, released commissions) — excludes escrow and external E-Confirm goods money.">
          {revMetric ? <MetricCard metric={revMetric} /> : null}
          {section.revenue.currency ? <p className="mt-2 text-xs text-slate-400">Reporting currency: <strong className="text-slate-200">{section.revenue.currency}</strong></p> : null}
          {section.revenue.income_streams.length ? (
            <ul className="mt-3 space-y-1 text-xs text-slate-300">
              {section.revenue.income_streams.map((item, idx) => {
                const s = incomeStreamSummary(item);
                return s ? <li key={idx} className="rounded border border-white/[0.06] px-2 py-1">{s}</li> : null;
              })}
            </ul>
          ) : null}
        </Panel>

        <Panel eyebrow="Stream 2 · Actual expenditure" title="Actual (invoice-backed)" description="Only provider invoices or confirmed actual cost records. Never combined with estimates.">
          {actualMetric ? <MetricCard metric={actualMetric} /> : null}
          <p className="mt-3 rounded-lg border border-emerald-400/15 bg-emerald-400/[0.04] p-2.5 text-[11px] text-emerald-100/90">
            Actual spend is reported strictly on its own. A null value means no actual cost record exists yet — not KES 0.
          </p>
        </Panel>

        <Panel eyebrow="Stream 3 · Estimated expenditure" title="Estimated (usage-priced)" description="Priced usage events from service_usage_events via service_costs. Never added to actual expenditure.">
          {estMetric ? <MetricCard metric={estMetric} /> : null}
          <p className="mt-3 rounded-lg border border-amber-300/15 bg-amber-300/[0.04] p-2.5 text-[11px] text-amber-100/90">
            Estimated usage pricing can differ from final invoices. Cross-currency sums are never performed.
          </p>
        </Panel>
      </div>

      <Panel eyebrow="Per currency" title="Expenditure breakdown by currency" description="Estimated and actual columns sit side by side and are never summed into one total or across currencies.">
        <SimpleTable
          headers={["Currency", "Estimated (minor)", "Services priced (est.)", "Actual (minor)", "Services with actual", "Unpriced note"]}
          rows={section.cost_breakdown_by_currency.map((c) => [
            <strong key="c" className="font-mono text-slate-100">{c.currency}</strong>,
            c.estimated_cost_minor !== null ? c.estimated_cost_minor.toLocaleString("en-KE") : "None recorded",
            `${c.estimated_services_priced} of ${c.services_total}`,
            c.actual_cost_minor !== null ? c.actual_cost_minor.toLocaleString("en-KE") : "None recorded",
            `${c.actual_services_with_records} of ${c.services_total}`,
            <span key="u" className="text-[11px] text-slate-500">Unknown costs stay unknown</span>,
          ])}
        />
      </Panel>

      <div className="grid gap-5 xl:grid-cols-2">
        <Panel eyebrow="AI / SMS / Email" title="Service category expenditure (estimated vs actual)">
          <MetricGrid metrics={otherMetrics} />
        </Panel>
        <Panel eyebrow="Legacy ledger (kept separate)" title="Recorded platform cost ledger" description={section.legacy_platform_cost_ledger.note}>
          <SimpleTable
            headers={["Currency", "Ledger basis", "Amount (minor units)"]}
            rows={section.legacy_platform_cost_ledger.rows.map((r) => [
              r.currency,
              r.estimated_flag ? <StatusBadge key="e" tone="warning">Estimated flag</StatusBadge> : <StatusBadge key="a" tone="info">Non-estimated flag</StatusBadge>,
              r.amount_minor.toLocaleString("en-KE"),
            ])}
          />
        </Panel>
      </div>

      <Panel eyebrow="Stream 4 · External escrow" title="External E-Confirm escrow transaction reporting" description="Reported in KES major currency units — kept entirely separate from BROKA revenue, balances and expenditure.">
        <div className="mb-4 flex items-start gap-3 rounded-xl border border-amber-400/35 bg-amber-400/[0.08] p-4 text-xs text-amber-100" data-testid="external-escrow-warning">
          <AlertTriangle size={18} className="mt-0.5 shrink-0 text-amber-300" aria-hidden="true" />
          <div>
            <p className="font-bold uppercase tracking-wide">NOT BROKA funds or revenue — external provider money</p>
            <p className="mt-1 leading-5 text-amber-100/90">{esc.warning}</p>
          </div>
        </div>
        <div className="mb-4 grid grid-cols-1 gap-3 sm:grid-cols-3 text-xs">
          <div className="nx-inset p-3"><p className="text-slate-400">Created in window ({esc.currency})</p><p className="mt-1 font-display text-xl font-bold text-white">{esc.created_in_window_amount_kes.toLocaleString("en-KE")} KES</p><p className="text-[10px] text-slate-500">{esc.created_in_window_count} escrows · {esc.unit}</p></div>
          <div className="nx-inset p-3"><p className="text-slate-400">Funded in window ({esc.currency})</p><p className="mt-1 font-display text-xl font-bold text-white">{esc.funded_in_window_amount_kes.toLocaleString("en-KE")} KES</p><p className="text-[10px] text-slate-500">{esc.funded_in_window_count} escrows funded by buyers at provider</p></div>
          <div className="nx-inset p-3"><p className="text-slate-400">Open / unsettled now ({esc.currency})</p><p className="mt-1 font-display text-xl font-bold text-white">{esc.currently_open_or_unsettled_amount_kes.toLocaleString("en-KE")} KES</p><p className="text-[10px] text-slate-500">{esc.currently_open_or_unsettled_count} escrows held externally</p></div>
        </div>
        <SimpleTable
          headers={["Current status", "Escrows", "Amount (KES major units, held externally)"]}
          rows={esc.by_current_status.map((s) => [s.status, String(s.count), s.amount_kes.toLocaleString("en-KE", { minimumFractionDigits: 2 })])}
        />
      </Panel>

      <Panel eyebrow="Ledger integrity" title="Reconciliation discrepancies & trial balance" description="Canonical ledger trial balance is shown only to administrators holding can_view_financial_records.">
        {section.reconciliation_discrepancies.available ? (
          <div>
            {section.reconciliation_discrepancies.note ? <p className="mb-3 text-xs text-slate-400">{section.reconciliation_discrepancies.note}</p> : null}
            <SimpleTable
              headers={["Ledger check / account", "Value"]}
              rows={Object.entries(section.reconciliation_discrepancies.trial_balance ?? {})
                .filter(([, v]) => v === null || typeof v === "string" || typeof v === "number" || typeof v === "boolean")
                .slice(0, 30)
                .map(([k, v]) => [<code key="k" className="text-[11px] text-slate-300">{k}</code>, String(v ?? "null")])}
            />
          </div>
        ) : (
          <div className="flex items-center gap-2 rounded-xl border border-white/10 bg-white/[0.02] p-4 text-xs text-slate-300">
            <Lock size={14} className="text-amber-200" aria-hidden="true" />
            <span>Reconciliation detail unavailable: {section.reconciliation_discrepancies.unavailable_reason || "Requires can_view_financial_records permission."}</span>
          </div>
        )}
      </Panel>
    </div>
  );
}

function ZenoPanel({ section }: { section: IntelligenceWorkspace["by_key"]["zeno"] }) {
  const lat = section.latency;
  return (
    <div className="space-y-5">
      <div className="space-y-2">
        {section.coverage_notes.map((note) => <p key={note} className="text-xs text-slate-400">{note}</p>)}
      </div>
      <MetricGrid metrics={section.metrics} />

      <div className="grid gap-5 xl:grid-cols-2">
        <Panel eyebrow="Modes" title="Zeno requests by mode" description="Customer assistant/buying modes from zeno_turns plus Admin Jarvis turns (admin_jarvis, 30-day retention).">
          <SimpleTable
            headers={["Mode", "User questions"]}
            rows={Object.entries(section.requests_by_mode).map(([mode, count]) => [<code key="m" className="text-slate-200">{mode}</code>, count.toLocaleString("en-KE")])}
          />
          <p className="mt-3 text-xs text-slate-400">Engaged customers: <strong className="text-white">{section.engagement.unique_customer_users}</strong> (previous window {section.engagement.previous_unique_customer_users}) · Active conversations {section.engagement.active_conversations} · New conversations {section.engagement.new_conversations}</p>
          {section.engagement.negotiation_ai_via_ai_messages_note ? <p className="mt-2 text-[11px] text-slate-500">{section.engagement.negotiation_ai_via_ai_messages_note}</p> : null}
        </Panel>

        <Panel eyebrow="Response latency" title="Zeno response latency" description="Admin Jarvis latency is measured from investigation metadata on assistant turns. Customer Zeno per-turn latency is not persisted — declared unavailable, never estimated.">
          <div className="grid grid-cols-3 gap-3 text-xs">
            <div className="nx-inset p-3"><p className="text-slate-400">Admin p50</p><p className="mt-1 font-display text-xl font-bold text-white">{lat.p50_ms !== null ? `${lat.p50_ms} ms` : "—"}</p></div>
            <div className="nx-inset p-3"><p className="text-slate-400">Admin p95</p><p className="mt-1 font-display text-xl font-bold text-white">{lat.p95_ms !== null ? `${lat.p95_ms} ms` : "—"}</p></div>
            <div className="nx-inset p-3"><p className="text-slate-400">Admin mean</p><p className="mt-1 font-display text-xl font-bold text-white">{lat.avg_ms !== null ? `${lat.avg_ms} ms` : "—"}</p></div>
          </div>
          <p className="mt-2 text-[11px] text-slate-500">
            Sampled {lat.admin_jarvis_sampled_turns} of {lat.admin_jarvis_total_assistant_turns_in_window} Admin Jarvis assistant turns (max {lat.admin_jarvis_latency_capped_at ?? 3000}). Tools invoked: {lat.tools_invoked_total} · tool errors: {lat.tool_errors_total}.
          </p>
          <div className="mt-3 rounded-lg border border-white/10 bg-white/[0.02] p-3 text-xs text-slate-300" data-testid="customer-zeno-latency-unavailable">
            <StatusBadge tone="neutral">Customer Zeno latency: not instrumented</StatusBadge>
            <p className="mt-1.5 text-[11px] text-slate-400">{lat.customer_zeno_latency_reason}</p>
          </div>
        </Panel>
      </div>

      <div className="grid gap-5 xl:grid-cols-2">
        <Panel eyebrow="Call sites" title="Requests by feature" description="AI service_usage_events grouped by call_site label.">
          <SimpleTable
            headers={["Feature (call_site)", "Calls", "Succeeded", "Failed"]}
            rows={section.requests_by_feature.map((f) => [<code key="f" className="text-slate-200">{f.feature}</code>, String(f.calls), String(f.succeeded), String(f.failed)])}
          />
        </Panel>
        <Panel eyebrow="Providers & models" title="Model & provider usage" description="Costs below are minor currency units per row's currency; unpriced calls are counted, never treated as 0-cost proof.">
          <SimpleTable
            headers={["Provider / Model", "Calls", "Tokens (in / out)", "Est. cost", "Unpriced calls"]}
            rows={section.model_provider_usage.map((m) => [
              <span key="p"><strong className="text-slate-100">{m.provider}</strong> · {m.model || m.service_key}</span>,
              String(m.calls),
              `${m.input_tokens} / ${m.output_tokens}`,
              `${m.currency} ${m.estimated_cost_minor} minor`,
              m.unpriced_calls > 0 ? <StatusBadge key="u" tone="warning">{m.unpriced_calls} unpriced</StatusBadge> : "0",
            ])}
          />
        </Panel>
      </div>

      <div className="grid gap-5 xl:grid-cols-2">
        <Panel eyebrow="Provider errors" title="AI provider errors" description="Failed and rejected AI provider calls (in-flight accepted calls excluded).">
          <SimpleTable
            headers={["Provider", "Service key", "Failed/rejected", "Total", "Failure rate"]}
            rows={section.provider_errors.map((e) => [e.provider, <code key="k" className="text-[11px]">{e.service_key}</code>, String(e.failed_or_rejected), String(e.total_events), pctOrDash(e.failure_rate_pct)])}
          />
        </Panel>
        <Panel eyebrow="AI spend" title="Estimated vs actual AI cost">
          <div className="grid grid-cols-2 gap-3 text-xs">
            <div className="nx-inset p-3"><p className="text-slate-400">Estimated AI cost</p><p className="mt-1 font-display text-xl font-bold text-white">{section.costs.ai_estimated_cost_minor !== null ? `${section.costs.currency ?? ""} ${(section.costs.ai_estimated_cost_minor / 100).toLocaleString("en-KE", { minimumFractionDigits: 2 })}` : "None recorded"}</p></div>
            <div className="nx-inset p-3"><p className="text-slate-400">Actual AI cost records</p><p className="mt-1 font-display text-xl font-bold text-white">{section.costs.ai_actual_cost_minor !== null ? `${section.costs.currency ?? ""} ${(section.costs.ai_actual_cost_minor / 100).toLocaleString("en-KE", { minimumFractionDigits: 2 })}` : "None recorded"}</p></div>
          </div>
          <p className="mt-3 text-xs text-slate-300">Unpriced AI usage events: <strong className="text-amber-200">{section.costs.unpriced_ai_events}</strong> · Tokens: {section.costs.input_tokens.toLocaleString("en-KE")} in / {section.costs.output_tokens.toLocaleString("en-KE")} out</p>
          <p className="mt-2 text-[11px] text-slate-500">{section.costs.note}</p>
        </Panel>
      </div>
    </div>
  );
}

function OperationalPanel({ section }: { section: IntelligenceWorkspace["by_key"]["operational"] }) {
  const cov = section.coverage;
  return (
    <div className="space-y-5">
      <div className="nx-panel flex flex-wrap items-center justify-between gap-3 p-4 text-xs text-slate-300">
        <div>
          <p className="font-semibold text-white">Multi-worker durability</p>
          <p className="mt-0.5 text-slate-400">{section.definitions?.multi_worker || "Figures come from durable ops_samples summed across all API processes, never one process's memory."}</p>
          {cov.sampling_started_at ? <p className="mt-1 text-slate-500">Sampling began {cov.sampling_started_at.slice(0, 10)} · {cov.samples} samples in window · {cov.reporting_now_instances ?? "—"} instances reporting currently</p> : <p className="mt-1 text-amber-200">{cov.unavailable_reason || "No operations samples recorded yet."}</p>}
        </div>
        <Link href="/service-health" className="focus-ring rounded-lg border border-[#8b75ff]/35 bg-[#8b75ff]/10 px-3 py-1.5 font-semibold text-[#ded8ff] hover:bg-[#8b75ff]/20">Open integration probes &amp; jobs</Link>
      </div>
      <MetricGrid metrics={section.metrics} />

      <div className="grid gap-4 md:grid-cols-3">
        <div className="nx-inset p-4 text-xs">
          <p className="text-slate-400">Database live probe</p>
          {cov.database_probe ? (
            <>
              <div className="mt-1.5"><StatusBadge tone={cov.database_probe.status === "ok" ? "success" : "danger"}>{cov.database_probe.status}</StatusBadge></div>
              <p className="mt-2 text-slate-300">{cov.database_probe.detail}</p>
            </>
          ) : <p className="mt-1 text-slate-500">Probe not included</p>}
        </div>
        <div className="nx-inset p-4 text-xs">
          <p className="text-slate-400">Redis live probe</p>
          {cov.redis_probe ? (
            <>
              <div className="mt-1.5"><StatusBadge tone={cov.redis_probe.status === "ok" ? "success" : cov.redis_probe.status === "degraded" ? "warning" : "danger"}>{cov.redis_probe.status}</StatusBadge></div>
              <p className="mt-2 text-slate-300">{cov.redis_probe.detail}</p>
            </>
          ) : <p className="mt-1 text-slate-500">Probe not included</p>}
        </div>
        <div className="nx-inset p-4 text-xs">
          <p className="text-slate-400">External integrations (live probes)</p>
          <p className="mt-2 text-slate-200">{cov.pool_live_this_process ? "Connection pool below is THIS process only." : ""}</p>
          <p className="mt-1 text-slate-400">
            OK {section.integrations.summary.ok ?? 0} · Degraded {section.integrations.summary.degraded ?? 0} · Unavailable {section.integrations.summary.unavailable ?? 0} · Unconfigured {section.integrations.summary.unconfigured ?? 0}
          </p>
        </div>
      </div>

      <Panel eyebrow="Background work" title="Background loops in window" description="Loop status from latest worker sample; task failures summed across all workers in the window.">
        <SimpleTable
          headers={["Loop", "Status", "Passes", "Failing tasks (count)"]}
          rows={section.loops.map((l) => [
            <span key="l" className="font-medium text-slate-100">{l.label}</span>,
            <StatusBadge key="s" tone={l.status === "ok" ? "success" : l.status === "stale" ? "danger" : "warning"}>{l.status}</StatusBadge>,
            String(l.passes),
            l.failing_tasks.length ? l.failing_tasks.map((t) => `${t.task} (${t.count})`).join(", ") : "None",
          ])}
        />
      </Panel>
    </div>
  );
}

function comparisonText(series: HistoricalSeries): string {
  const c = series.comparison;
  const cur = c.current_sum ?? c.current_avg ?? null;
  const prev = c.previous_sum ?? c.previous_avg ?? null;
  const kind = c.current_sum !== undefined ? "Total" : "Average";
  return `${kind}: current window ${cur !== null ? cur.toLocaleString("en-KE") : "unmeasured"} vs previous window ${prev !== null ? prev.toLocaleString("en-KE") : "unmeasured"}${typeof c.change_pct === "number" ? ` (${c.change_pct > 0 ? "+" : ""}${c.change_pct}%)` : ""}`;
}

function HistoricalPanel({ data, onCapture }: { data: IntelligenceHistorical; onCapture?: () => void }) {
  const capture = useCaptureSnapshot();
  const [captureMsg, setCaptureMsg] = useState<string | null>(null);
  const [captureErr, setCaptureErr] = useState<string | null>(null);

  async function handleCapture() {
    setCaptureMsg(null);
    setCaptureErr(null);
    try {
      const out = await capture.mutateAsync();
      setCaptureMsg(`Snapshot captured for ${out.snapshot_date}: ${out.available_listings} available listings, ${out.active_stores} active stores, ${out.total_users} users.`);
      onCapture?.();
    } catch (err) {
      setCaptureErr(
        err instanceof AdminRequestError && err.status === 403
          ? "Capturing a daily snapshot requires the can_manage_users permission."
          : err instanceof Error
            ? err.message
            : "Snapshot capture failed.",
      );
    }
  }

  return (
    <div className="space-y-5">
      <div className="nx-panel flex flex-wrap items-center justify-between gap-3 p-4 text-xs">
        <div>
          <p className="font-semibold text-white">Historical comparisons ({data.from} to {data.to}, compared with {data.previous_from} to {data.previous_to})</p>
          <p className="mt-1 text-slate-400">Days before a series&apos; first measurement are null — rendered as gaps on charts, never as zero. Snapshot-backed supply history begins on the first snapshot date.</p>
        </div>
        <button
          type="button"
          onClick={() => void handleCapture()}
          disabled={capture.isPending}
          className="focus-ring inline-flex items-center gap-2 rounded-lg bg-[#8b75ff] px-3.5 py-2 text-xs font-semibold text-white hover:bg-[#7a64ee] disabled:opacity-50"
        >
          <Camera size={14} aria-hidden="true" />
          {capture.isPending ? "Capturing snapshot…" : "Capture today's snapshot"}
        </button>
      </div>
      {captureMsg ? <p role="status" className="rounded-xl border border-emerald-400/25 bg-emerald-400/[0.07] px-4 py-3 text-xs text-emerald-100">{captureMsg}</p> : null}
      {captureErr ? <p role="alert" className="rounded-xl border border-rose-400/25 bg-rose-400/[0.07] px-4 py-3 text-xs text-rose-200">{captureErr}</p> : null}

      {data.series.map((series, index) => (
        <Panel
          key={series.key}
          id={`historical-${series.key}`}
          eyebrow={`Historical ${index + 1} · ${series.source}`}
          title={series.title}
          description={series.note}
          actions={<CoverageBadge label="Earliest measurement (coverage started)" date={series.coverage_started_on} />}
        >
          <p className="mb-3 text-xs font-medium text-slate-300">{comparisonText(series)}</p>
          <div className={cn("grid gap-4", series.extra_series.length ? "xl:grid-cols-2" : "grid-cols-1")}>
            <div>
              <p className="mb-1.5 text-[11px] font-semibold text-slate-300">{series.unit}{series.currencies_present && series.currencies_present.length > 1 ? ` (multiple currencies present: ${series.currencies_present.join(", ")} — showing ${series.currency ?? "primary only"})` : ""}</p>
              <NullGapLineChart points={series.points} label={`${series.title} primary series`} unitLabel={` (${series.unit})`} />
            </div>
            {series.extra_series.slice(0, series.key === "category_supply_demand" ? 1 : 2).map((extra) => (
              <div key={extra.key}>
                <p className="mb-1.5 text-[11px] font-semibold text-slate-300">{extra.title}{extra.coverage_started_on ? ` · since ${extra.coverage_started_on}` : ""}</p>
                <NullGapLineChart points={extra.points} label={`${series.title} ${extra.title}`} stroke="#a895ff" unitLabel={` (${extra.unit})`} />
              </div>
            ))}
          </div>
        </Panel>
      ))}
    </div>
  );
}

export function PlatformIntelligenceWorkspace({
  initialSection = "users",
}: {
  initialSection?: string;
}) {
  const [tab, setTab] = useState<IntelligenceSectionTab>(isSectionTab(initialSection) ? initialSection : "users");
  const [days, setDays] = useState<WindowDays>("30");

  useEffect(() => {
    if (isSectionTab(initialSection)) setTab(initialSection);
  }, [initialSection]);

  const daysQuery = useMemo(() => new URLSearchParams({ days }), [days]);
  const workspace = useAdminResource("intelligenceWorkspace", daysQuery, tab !== "historical");
  const historical = useAdminResource("intelligenceHistorical", daysQuery, tab === "historical");

  const activeQuery = tab === "historical" ? historical : workspace;
  const activeData = tab === "historical" ? historical.data : workspace.data;

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <DataFreshness
          state={activeQuery.isLoading ? "loading" : activeQuery.isError ? "error" : activeData ? "ready" : "unavailable"}
          generatedAt={activeData?.generated_at}
          windowLabel={`${days} days vs previous ${days} days`}
          source={tab === "historical" ? "GET /admin/intelligence/historical — snapshots, ledgers & ops_samples" : "GET /admin/intelligence/workspace — durable ledgers & multi-worker ops_samples"}
        />
        <Segmented label="Analysis window" value={days} options={[...DAY_OPTIONS]} onChange={setDays} />
      </div>

      <div role="tablist" aria-label="Platform intelligence sections" className="flex flex-wrap gap-2">
        {SECTION_TABS.map((item) => {
          const selected = tab === item.value;
          return (
            <button
              key={item.value}
              type="button"
              role="tab"
              aria-selected={selected}
              onClick={() => setTab(item.value)}
              className={cn(
                "focus-ring rounded-lg border px-3.5 py-2 text-xs font-semibold transition",
                selected ? "border-[#8b75ff]/60 bg-[#8b75ff]/15 text-white" : "border-white/10 bg-white/[0.03] text-slate-400 hover:text-white",
              )}
            >
              {item.label}
            </button>
          );
        })}
      </div>

      {tab === "historical" ? (
        historical.isLoading ? (
          <ResourceState state="loading" message="Reading historical series and coverage boundaries…" />
        ) : historical.isError ? (
          isEndpointMissing(historical.error) ? (
            <ResourceState state="unavailable" message="Historical analytics need the upgraded BROKA API (GET /admin/intelligence/historical)." />
          ) : (
            <ResourceState state="error" message={historical.error instanceof Error ? historical.error.message : "Historical analytics could not be loaded."} action={<button type="button" onClick={() => void historical.refetch()} className="focus-ring rounded-lg border border-white/10 px-3 py-1.5 text-xs text-slate-200">Retry</button>} />
          )
        ) : historical.data ? (
          <HistoricalPanel data={historical.data} />
        ) : null
      ) : workspace.isLoading ? (
        <ResourceState state="loading" message="Computing the six platform intelligence dimensions from durable sources…" />
      ) : workspace.isError ? (
        isEndpointMissing(workspace.error) ? (
          <ResourceState state="unavailable" message="Platform intelligence needs the upgraded BROKA API (GET /admin/intelligence/workspace)." />
        ) : (
          <ResourceState state="error" message={workspace.error instanceof Error ? workspace.error.message : "Platform intelligence could not be loaded."} action={<button type="button" onClick={() => void workspace.refetch()} className="focus-ring rounded-lg border border-white/10 px-3 py-1.5 text-xs text-slate-200">Retry</button>} />
        )
      ) : workspace.data ? (
        <>
          {tab === "users" ? <UsersPanel section={workspace.data.by_key.users} /> : null}
          {tab === "commerce" ? <CommercePanel section={workspace.data.by_key.commerce} /> : null}
          {tab === "marketplace" ? <MarketplacePanel section={workspace.data.by_key.marketplace} /> : null}
          {tab === "financial" ? <FinancialPanel section={workspace.data.by_key.financial} /> : null}
          {tab === "zeno" ? <ZenoPanel section={workspace.data.by_key.zeno} /> : null}
          {tab === "operational" ? <OperationalPanel section={workspace.data.by_key.operational} /> : null}
          {workspace.data.not_instrumented.length ? (
            <Panel eyebrow="Measurement limits" title="Not instrumented (never estimated)" description="Metrics BROKA does not measure directly, so this workspace reports them explicitly instead of inventing values.">
              <ul className="space-y-1.5 text-xs text-slate-400">
                {workspace.data.not_instrumented.map((n) => <li key={n.metric}><code className="text-slate-300">{n.metric}</code>: {n.reason}</li>)}
              </ul>
            </Panel>
          ) : null}
        </>
      ) : null}
    </div>
  );
}
