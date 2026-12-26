"use client";

import { ChevronDown, Search, SlidersHorizontal, X } from "lucide-react";
import { useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import { useDebouncedValue } from "@/hooks/use-debounced-value";
import { useRouter, useSearchParams } from "next/navigation";
import { checkAdminSession } from "@/lib/auth/client-session";

import { AdminRequestError, useAdminResource, useAdminUsers } from "@/hooks/use-admin-resource";
import { Chip, DataFreshness, PageHeader } from "@/components/intelligence/visuals";
import { Skeleton, ResourceState, StatusBadge, UnavailablePanel } from "@/components/ui/primitives";
import { UsersTable } from "@/components/dashboard/users-table";
import { ValidatedResourceView } from "@/components/dashboard/validated-resource-view";
import { MarketplaceAnalytics } from "@/components/dashboard/analytics/marketplace-analytics";
import { UserIntelligenceView } from "@/components/dashboard/user-intelligence/user-intelligence-view";

import type { StaticAdminResource } from "@/types/broka";
type WsFilter =
  | { kind: "search"; param: string; placeholder: string }
  | { kind: "select"; param: string; label: string; options: Array<{ value: string; label: string }> };
type WorkspaceDefinition = {
  title: string; eyebrow: string; description: string; missing: string;
  resource?: StaticAdminResource; endpoint?: string;
  filters?: WsFilter[]; pageSize?: number; defaults?: Record<string, string>;
  // Self-fetching chart sections (timeseries analytics) render instead of
  // the generic resource table; they own their own loading/error states.
  custom?: "marketplaceAnalytics" | "userIntelligence";
  redirectLink?: { href: string; label: string };
};

const ALL = { value: "all", label: "All" };
const DEAL_STATUSES = ["negotiating", "agreed", "paid", "released", "refunded", "disputed", "cancelled", "awaiting_condition_check", "awaiting_resolution", "awaiting_replacement", "goods_not_arrived"];
const LISTING_STATUSES = ["active", "pending", "completed", "cancelled"];
const DISPUTE_STATES = ["open", "waiting_seller_explanation", "waiting_buyer_decision", "waiting_replacement", "waiting_return", "ai_review", "ready_for_refund", "ready_for_release", "escalated", "closed_refunded", "closed_released"];
const MPESA_STATUSES = ["pending", "success", "failed"];
const ZETUPAY_STATUSES = ["initiated", "processing", "success", "failed"];

const options = (values: string[]) => [ALL, ...values.map((status) => ({ value: status, label: status.replaceAll("_", " ") }))];

function isEmptyList(data: unknown): boolean {
  if (Array.isArray(data)) return data.length === 0;
  if (data && typeof data === "object" && "items" in data) {
    const items = (data as { items?: unknown }).items;
    if (Array.isArray(items)) return items.length === 0;
  }
  return false;
}

const workspaces: Record<string, WorkspaceDefinition> = {
  listings: {
    title: "Listings", eyebrow: "Marketplace operations", endpoint: "/admin/listings", resource: "listings",
    description: "Read-only moderation overview of every listing. Counts and rows come straight from the listing table; no moderation mutation is exposed by the backend.",
    missing: "Admin listing enumeration is unavailable.",
    filters: [{ kind: "search", param: "search", placeholder: "Filter by listing name" }, { kind: "select", param: "status", label: "Status", options: options(LISTING_STATUSES) }],
  },
  deals: {
    title: "Deals", eyebrow: "Marketplace operations", endpoint: "/admin/deals", resource: "deals",
    description: "Deal lifecycle visibility with escrow-relevant timestamps. Money movement remains with the escrow engine; this queue is read-only.",
    missing: "Admin deal queue is unavailable.",
    filters: [{ kind: "select", param: "status", label: "Status", options: options(DEAL_STATUSES) }, { kind: "search", param: "seller_id", placeholder: "Filter by seller id" }, { kind: "search", param: "buyer_id", placeholder: "Filter by buyer id" }],
  },
  stores: {
    title: "Stores", eyebrow: "Marketplace operations", endpoint: "/admin/stores", resource: "stores",
    description: "Store directory backed by the store table. Soft-deleted stores are excluded unless explicitly requested.",
    missing: "Admin store enumeration is unavailable.",
    filters: [{ kind: "search", param: "search", placeholder: "Filter by store name or slug" }, { kind: "select", param: "deleted", label: "Deleted", options: [{ value: "all", label: "Live stores" }, { value: "true", label: "Deleted only" }] }],
  },
  users: {
    title: "All Users", eyebrow: "Identity & access", endpoint: "/admin/users", resource: "users",
    description: "User review with server-side search, account type and admin filters. The filtered total comes from X-Total-Count.",
    missing: "Admin user list is unavailable.",
    filters: [{ kind: "search", param: "search", placeholder: "Search name, email or phone" }, { kind: "select", param: "type", label: "Filter", options: [{ value: "all", label: "All" }, { value: "buyer", label: "Buyers only" }, { value: "buyer_seller", label: "Sellers" }, { value: "admin", label: "Admins" }, { value: "flagged", label: "Flagged" }, { value: "restricted", label: "Restricted" }, { value: "suspended", label: "Suspended / Banned" }] }],
  },
  fraud: {
    title: "Fraud events", eyebrow: "Trust & Safety", endpoint: "/admin/fraud-events", resource: "fraudEvents",
    description: "Engine-recorded flag events. Resolving an event records the reviewer and an audit row; it does not silently edit trust.",
    missing: "Fraud events endpoint is unavailable.",
    filters: [{ kind: "select", param: "state", label: "State", options: [{ value: "all", label: "All" }, { value: "open", label: "Open" }, { value: "resolved", label: "Resolved" }] }, { kind: "search", param: "user_id", placeholder: "Filter by user id" }],
  },
  disputes: {
    title: "Disputes", eyebrow: "Trust & Safety", endpoint: "/admin/disputes", resource: "disputes",
    description: "Dispute-engine cases with rule/AI decision context and deal amounts. Resolution stays with the existing engine and its fund guards.",
    missing: "Admin dispute queue is unavailable.",
    filters: [{ kind: "select", param: "state", label: "State", options: options(DISPUTE_STATES) }],
  },
  transactions: {
    title: "Transactions", eyebrow: "Financial operations", endpoint: "/admin/transactions", resource: "transactions",
    description: "Legacy M-Pesa (Daraja) transactions. Payments is the cross-provider operational view.",
    missing: "Transactions endpoint is unavailable.",
    filters: [{ kind: "select", param: "status", label: "Status", options: options(MPESA_STATUSES) }],
  },
  payments: {
    title: "Payments", eyebrow: "Financial operations", endpoint: "/admin/payments", resource: "payments",
    description: "Normalized cross-provider payment queue. Counts always reflect the whole table, not just the returned page.",
    missing: "Payments endpoint is unavailable.",
    filters: [{ kind: "search", param: "search", placeholder: "Search reference, phone or payment id" }, { kind: "select", param: "source", label: "Provider", options: [{ value: "all", label: "All providers" }, { value: "mpesa", label: "M-Pesa" }, { value: "zetupay", label: "ZetuPay" }] }, { kind: "select", param: "status", label: "Status", options: [] }],
  },
  "finance-integrity": {
    title: "Finance Integrity", eyebrow: "Financial operations", endpoint: "/admin/finance-integrity", resource: "financeIntegrity",
    description: "Reconciliation checks: released deals must have a ledger escrow debit and a revenue credit; refunds recorded must be distinguishable from refunds returned.",
    missing: "Finance integrity endpoint is unavailable.",
  },
  "service-health": {
    title: "Service Health", eyebrow: "System administration", endpoint: "/admin/health/services", resource: "serviceHealth",
    description: "Live DB/Redis probes with latency, plus provider configuration checks that never claim a live provider state.",
    missing: "Service health endpoint is unavailable.",
  },
  "zeno/activity": {
    title: "Zeno AI Activity", eyebrow: "BROKA intelligence", endpoint: "/admin/zeno/activity", resource: "zenoActivity",
    description: "Durable Zeno signals from negotiation_messages and audit_logs. Provider/model usage, latency and token costs are declared not instrumented rather than fabricated.",
    missing: "Zeno activity endpoint is unavailable.",
    defaults: { window_hours: "168" },
    filters: [{ kind: "select", param: "window_hours", label: "Window", options: [{ value: "24", label: "24 hours" }, { value: "168", label: "7 days" }, { value: "720", label: "30 days" }] }],
  },
  "zeno/savings": {
    title: "Zeno AI Savings", eyebrow: "BROKA intelligence", endpoint: "/admin/ai-savings", resource: "aiSavings",
    description: "Process-local classification counters: how many relay classifications the prefilter and cache avoided. Not billing data.",
    missing: "AI savings endpoint is unavailable.",
  },
  "audit-logs": {
    title: "Audit Logs", eyebrow: "System administration", endpoint: "/admin/audit-logs", resource: "auditLogs",
    description: "Immutable, read-only audit trail, including every administrative mutation performed through this dashboard.",
    missing: "Audit logs endpoint is unavailable.",
    filters: [{ kind: "search", param: "action", placeholder: "Filter by action" }, { kind: "search", param: "actor_id", placeholder: "Filter by actor id" }, { kind: "search", param: "resource_type", placeholder: "Filter by resource type" }, { kind: "search", param: "resource_id", placeholder: "Filter by record / resource id" }],
  },
  diagnostics: { title: "Diagnostics", eyebrow: "System administration", description: "Live E-Confirm fee-quote probe; no credentials are exposed.", endpoint: "/admin/diagnostics/econfirm", resource: "econfirmDiagnostics", missing: "E-Confirm diagnostics endpoint is unavailable." },
  "diagnostics/client-ip": { title: "Client IP Diagnostics", eyebrow: "System administration", description: "Deployment proxy resolution diagnostics from the authenticated admin endpoint.", endpoint: "/admin/diagnostics/client-ip", resource: "clientIpDiagnostics", missing: "Client IP diagnostics endpoint is unavailable." },
  events: { title: "Events", eyebrow: "System administration", description: "The static event catalog: every event type by domain. Instance records are not exposed by the backend.", endpoint: "/admin/event-catalog", resource: "eventCatalog", missing: "Event catalog endpoint is unavailable." },
  "workflow-versions": { title: "Workflow Versions", eyebrow: "System administration", description: "Registered workflow rule sets and the current version.", endpoint: "/admin/workflow-versions", resource: "workflowVersions", missing: "Workflow versions endpoint is unavailable." },
  "analytics/platform": { title: "Platform Analytics", eyebrow: "Analytics", description: "Real event counters for the current process only; they reset on deploy and are per-worker.", endpoint: "/admin/event-metrics", resource: "eventMetrics", missing: "Event metrics endpoint is unavailable." },
  escrow: { title: "Escrow", eyebrow: "Financial operations", description: "Escrow state is read-only here: finance integrity and deal detail expose balances, while money movement stays with the escrow engine.", missing: "Use Finance Integrity and Deal Detail for escrow visibility.", redirectLink: { href: "/finance-integrity", label: "Open Finance Integrity" } },
  commissions: { title: "Commissions", eyebrow: "Financial operations", description: "Recognised commission is on the Command Center and Finance Integrity pages. No time-series commission analytics endpoint exists.", missing: "Use Finance Integrity or Revenue for commission visibility.", redirectLink: { href: "/revenue", label: "Open Revenue" } },
  "zeno/negotiations": { title: "Zeno Negotiations", eyebrow: "BROKA intelligence", description: "Negotiation message counts are on the Zeno Activity page from durable tables.", missing: "Per-negotiation admin detail is not exposed by the backend.", redirectLink: { href: "/zeno/activity", label: "Open Zeno AI Activity" } },
  "analytics/marketplace": { title: "Marketplace Analytics", eyebrow: "Analytics", description: "GMV, deals, listings and disputes as durable time-series from the admin analytics endpoint.", missing: "No marketplace time-series analytics endpoint exists.", endpoint: "/admin/analytics/timeseries", custom: "marketplaceAnalytics" },
  "analytics/users": { title: "User intelligence", eyebrow: "Analytics", description: "Live presence, DAU, WAU and MAU, session length, retention and the account activity table.", missing: "The user activity endpoints are not available on this backend.", endpoint: "/admin/activity/engagement", custom: "userIntelligence" },
  settings: { title: "Settings", eyebrow: "Control center", description: "Deployment settings remain server-owned and never reveal API keys or secret values.", missing: "This deployment intentionally exposes no browser-side secret or direct backend setting mutation.", redirectLink: { href: "/operations", label: "Open Operations" } },
};

function buildQuery(params: URLSearchParams, definition: WorkspaceDefinition, page: number): URLSearchParams {
  const query = new URLSearchParams();
  for (const filter of definition.filters ?? []) {
    const raw = params.get(filter.param) ?? definition.defaults?.[filter.param];
    if (!raw || raw === "all") continue;
    if (filter.param === "type" && raw === "flagged") { query.set("flagged_only", "true"); continue; }
    if (filter.param === "type" && (raw === "restricted" || raw === "suspended")) { query.set("account_status", raw); continue; }
    if (filter.param === "type" && raw === "admin") { query.set("is_admin", "true"); continue; }
    if (filter.param === "type") { query.set("account_type", raw); continue; }
    if (filter.param === "state" && definition.resource === "fraudEvents") { query.set("resolved", raw === "resolved" ? "true" : "false"); continue; }
    query.set(filter.param, raw);
  }
  query.set("limit", String(definition.pageSize ?? 50));
  query.set("offset", String((page - 1) * (definition.pageSize ?? 50)));
  return query;
}

function DebouncedSearchInput({ placeholder, initialValue, onCommit }: { placeholder: string; initialValue: string; onCommit: (value: string | null) => void }) {
  const [value, setValue] = useState(initialValue);
  const debounced = useDebouncedValue(value, 300);
  const committed = useMemo(() => debounced.trim() || null, [debounced]);
  useEffect(() => {
    if ((initialValue ?? "") !== (committed ?? "")) onCommit(committed);
  }, [committed]);
  useEffect(() => { setValue(initialValue); }, [initialValue]);
  return <div className="relative min-w-0 flex-1 basis-[220px]"><Search size={16} className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-600" aria-hidden="true" /><input value={value} onChange={(event) => setValue(event.target.value)} placeholder={placeholder} aria-label={placeholder} className="h-10 w-full rounded-lg border border-white/[0.08] bg-black/25 pl-9 pr-3 text-xs text-slate-200 placeholder:text-slate-600 transition focus:border-[#8b75ff]/60 focus:bg-black/40" /></div>;
}

function FilterToolbar({ definition, params, onSet, onSetMany }: { definition: WorkspaceDefinition; params: URLSearchParams; onSet: (param: string, value: string | null) => void; onSetMany: (updates: Record<string, string | null>) => void }) {
  const active = (definition.filters ?? []).filter((filter) => params.get(filter.param) && params.get(filter.param) !== "all");
  if (!definition.filters?.length) return null;
  const source = params.get("source");
  // Remount the uncontrolled inputs when a filter changes elsewhere (Clear,
  // back/forward), but not for the search text or the page: keying on the
  // whole query string remounted the form on every debounced keystroke and
  // threw the cursor out of the search box mid-word.
  const formKey = Array.from(params.entries()).filter(([param]) => param !== "search" && param !== "page").map(([param, value]) => `${param}=${value}`).join("&");
  return <section className="nx-panel relative p-4">
    <div className="mb-3 flex items-center justify-between gap-3">
      <span className="text-[10px] font-bold uppercase tracking-[0.16em] text-[#55ddf2]">Query · {definition.title}</span>
      <span className="hidden rounded-full border border-white/[0.08] bg-white/[0.03] px-2.5 py-0.5 text-[10px] font-medium text-slate-400 sm:inline">{active.length ? `${active.length} filter${active.length === 1 ? "" : "s"} active` : "URL-bound filters"}</span>
    </div>
    <form key={formKey} className="flex flex-wrap items-center gap-3" onSubmit={(event) => event.preventDefault()}>
      {(definition.filters ?? []).map((filter) => {
        if (filter.kind === "search" && filter.param === "search") {
          return <DebouncedSearchInput key={filter.param} placeholder={filter.placeholder} initialValue={params.get(filter.param) ?? ""} onCommit={(value) => onSet("search", value)} />;
        }
        return null;
      })}
      {(definition.filters ?? []).filter((filter): filter is Extract<WsFilter, { kind: "search" }> => filter.kind === "search" && filter.param !== "search").map((filter) => <input key={filter.param} defaultValue={params.get(filter.param) ?? ""} placeholder={filter.placeholder} aria-label={filter.placeholder} onBlur={(event) => onSet(filter.param, event.target.value.trim() || null)} onKeyDown={(event) => { if (event.key === "Enter") { event.preventDefault(); onSet(filter.param, event.currentTarget.value.trim() || null); } }} className="h-10 w-full min-w-0 rounded-lg border border-white/[0.08] bg-black/25 px-3 text-xs text-slate-200 placeholder:text-slate-600 transition focus:border-[#8b75ff]/60 focus:bg-black/40 sm:w-auto sm:min-w-[180px]" />)}
      {(definition.filters ?? []).filter((filter) => filter.kind === "select").map((filter) => {
        const dynamicOptions = filter.param === "status" && definition.resource === "payments" ? (source === "mpesa" ? options(MPESA_STATUSES) : source === "zetupay" ? options(ZETUPAY_STATUSES) : []) : filter.options;
        if (!dynamicOptions.length) return null;
        return <label key={filter.param} className="inline-flex shrink-0 items-center gap-2 rounded-lg border border-white/[0.08] bg-black/25 px-3 py-2 text-xs text-slate-400 transition hover:border-[#8b75ff]/30"><SlidersHorizontal size={14} aria-hidden="true" /><span className="text-slate-500">{filter.label}</span><select defaultValue={params.get(filter.param) ?? definition.defaults?.[filter.param] ?? "all"} onChange={(event) => { if (filter.param === "source") onSetMany({ status: null, [filter.param]: event.target.value }); else onSet(filter.param, event.target.value); }} className="bg-transparent text-xs font-semibold text-slate-200 outline-none [&>option]:bg-[#0b0e1a]">{dynamicOptions.map((option) => <option key={option.value} value={option.value}>{option.label}</option>)}</select><ChevronDown size={13} aria-hidden="true" /></label>;
      })}
      <button type="submit" className="deck-button focus-ring h-10 shrink-0 px-4 text-xs">Apply search</button>
      {active.length ? <button type="button" onClick={() => onSetMany(Object.fromEntries(active.map((filter) => [filter.param, null])))} className="focus-ring inline-flex h-10 items-center gap-1.5 rounded-lg border border-white/[0.08] px-3 text-xs font-semibold text-slate-400 transition hover:border-rose-300/30 hover:text-slate-200"><X size={13} aria-hidden="true" />Clear</button> : null}
    </form>
  </section>;
}

export function ResourceWorkspace({ slug }: { slug: string[] }) {
  const definition = workspaces[slug.join("/")];
  const router = useRouter();
  const searchParams = useSearchParams();
  const params = useMemo(() => new URLSearchParams(searchParams.toString()), [searchParams]);
  const page = Math.max(1, Number(params.get("page") ?? "1") || 1);
  const query = useMemo(() => buildQuery(params, definition, page), [params, definition, page]);
  const activeFilters = (definition.filters ?? []).filter((filter) => {
    const value = params.get(filter.param);
    return value && value !== "all" && value !== definition.defaults?.[filter.param];
  });

  const isUsers = definition.resource === "users";
  const resourceQuery = useAdminResource(definition.resource ?? "summary", query, Boolean(definition.resource) && !isUsers);
  const usersQuery = useAdminUsers(query, isUsers);
  const queryState = isUsers ? usersQuery : resourceQuery;
  const error = queryState.error instanceof AdminRequestError ? queryState.error : null;
  const refetch = queryState.refetch;
  const errorStatus = error?.status;
  const slugKey = slug.join("/");
  const queryString = query.toString();
  // At most one automatic recovery per query per 30s: never loop redirects.
  const lastRecovery = useRef<{ signature: string; at: number } | null>(null);
  const [checkingSession, setCheckingSession] = useState(false);
  const [recoveryMessage, setRecoveryMessage] = useState<string | null>(null);

  useEffect(() => {
    if (errorStatus !== 401) return;
    const signature = `${slugKey}:${queryString}`;
    const now = Date.now();
    if (lastRecovery.current?.signature === signature && now - lastRecovery.current.at < 30_000) return;
    lastRecovery.current = { signature, at: now };

    let cancelled = false;
    setCheckingSession(true);
    setRecoveryMessage(null);
    void checkAdminSession().then((status) => {
      if (cancelled) return;
      setCheckingSession(false);
      if (status === "active") {
        // A parallel request already renewed the cookies (or this read saw a
        // stale token). Reload in place instead of signing the admin out.
        setRecoveryMessage(null);
        void refetch();
      } else if (status === "expired") {
        // /api/auth/me confirmed the token was refused and cleared cookies.
        router.replace("/login?reason=session");
      } else if (status === "forbidden") {
        setRecoveryMessage("Your BROKA account is not authorized for this resource.");
      } else {
        setRecoveryMessage("We could not verify your session because the server is busy. Your sign-in is still active — try again.");
      }
    });
    return () => { cancelled = true; };
  }, [errorStatus, slugKey, queryString, refetch, router]);

  function setParams(updates: Record<string, string | null>) {
    const next = new URLSearchParams(searchParams.toString());
    for (const [param, value] of Object.entries(updates)) {
      if (value === null || value === "" || value === "all") next.delete(param); else next.set(param, value);
    }
    if (Object.keys(updates).some((param) => param !== "page")) next.delete("page");
    // Not next.size: older Safari and Android WebViews lack it.
    const search = next.toString();
    router.replace(search ? `?${search}` : "?", { scroll: false });
  }

  function setParam(param: string, value: string | null) {
    setParams({ [param]: value });
  }

  // The user workspace draws its own header and sections.
  if (definition.custom === "userIntelligence") {
    return <UserIntelligenceView />;
  }

  if (definition.custom) {
    return <div className="space-y-6">
      <PageHeader
        eyebrow={definition.eyebrow}
        title={definition.title}
        description={definition.description}
        actions={<StatusBadge tone="neutral">Time-series surface</StatusBadge>}
      />
      <MarketplaceAnalytics />
    </div>;
  }

  if (!definition.resource) {
    return <div className="space-y-6">
      <PageHeader eyebrow={definition.eyebrow} title={definition.title} description={definition.description} actions={<StatusBadge tone="neutral">{definition.endpoint ? "Read-only surface" : "Endpoint required"}</StatusBadge>} />
      <UnavailablePanel
        title={definition.endpoint ? "Redirected surface" : "Backend endpoint not present"}
        detail={definition.missing}
        action={definition.redirectLink ? (
          <Link href={definition.redirectLink.href} className="deck-button focus-ring inline-flex items-center px-3.5 py-2 text-xs">
            {definition.redirectLink.label}
          </Link>
        ) : undefined}
      />
    </div>;
  }

  const state = queryState.isLoading ? "loading" : error?.status === 401 ? "unauthorized" : error?.status === 403 ? "forbidden" : error ? "error" : "ready";
  const endpointMissing = error?.status === 404;
  const stateMessage = state === "loading" ? "Loading backend data" : state === "unauthorized" ? (recoveryMessage ?? (checkingSession ? "Checking your session…" : "We could not load this data with the current sign-in. Your session has been kept — try again.")) : state === "forbidden" ? "Your BROKA account is not authorized for this resource." : state === "error" ? (endpointMissing ? "This workspace needs the upgraded backend — the live API does not expose this endpoint yet (HTTP 404). It activates automatically after the backend upgrade." : error?.message ?? "Unable to load this BROKA resource") : "";
  const data = isUsers ? usersQuery.data?.rows : resourceQuery.data;
  const usersTotal = usersQuery.data?.total;
  const total: number | undefined = isUsers ? usersTotal ?? undefined : (resourceQuery.data as { total?: number } | undefined)?.total;
  const paginated = Boolean(definition.resource && ["deals", "listings", "stores", "disputes", "users"].includes(definition.resource));
  const pageSize = definition.pageSize ?? 50;
  // When the backend does not return X-Total-Count, a full page still means
  // another page may exist; never invent a total from the page length.
  const hasNext = paginated && (typeof total === "number" ? page * pageSize < total : isUsers && (usersQuery.data?.rows.length ?? 0) >= pageSize);
  const empty = state === "ready" && data ? (isUsers ? (usersQuery.data?.rows.length ?? 0) === 0 : isEmptyList(data)) : false;

  return <div className="space-y-6">
    <PageHeader
      eyebrow={definition.eyebrow}
      title={definition.title}
      description={definition.description}
      meta={<>
        <DataFreshness
          label="Server-filtered query"
          state={state === "ready" ? "ready" : state === "loading" ? "loading" : endpointMissing ? "unavailable" : "error"}
          windowLabel={typeof total === "number" ? `${total.toLocaleString("en-KE")} matching record${total === 1 ? "" : "s"}` : "filtered list"}
          source={`GET ${definition.endpoint}. Filters and the page are stored in the URL; totals come from the backend, never from the visible rows.`}
        />
        {activeFilters.map((filter) => (
          <Chip key={filter.param} tone="info">{filter.kind === "select" ? filter.label : filter.placeholder}: {params.get(filter.param)}</Chip>
        ))}
      </>}
      actions={<>
        {typeof total === "number" ? <StatusBadge tone="info">{total.toLocaleString("en-KE")} matching record{total === 1 ? "" : "s"}</StatusBadge> : null}
        <StatusBadge tone={state === "ready" ? "success" : state === "loading" || endpointMissing ? "warning" : "danger"}>{state === "ready" ? "Live backend data" : state === "loading" ? "Loading" : endpointMissing ? "Awaiting backend upgrade" : "Unavailable"}</StatusBadge>
      </>}
    />

    <FilterToolbar definition={definition} params={params} onSet={setParam} onSetMany={setParams} />

    <section className="nx-panel relative overflow-hidden">
      {state === "loading" ? <div className="space-y-2 p-4" aria-busy="true">{[0, 1, 2, 3, 4, 5].map((row) => <div key={row} className="flex items-center gap-3"><Skeleton className="h-12 flex-1" /><Skeleton className="hidden h-12 w-28 sm:block" /><Skeleton className="hidden h-12 w-16 md:block" /></div>)}</div> : state !== "ready" || !data ? <div className="p-5"><ResourceState state={endpointMissing ? "unavailable" : state === "ready" ? "loading" : state} message={stateMessage} action={state === "error" || state === "unauthorized" ? <button type="button" onClick={() => { lastRecovery.current = null; setRecoveryMessage(null); void refetch(); }} className="deck-button focus-ring rounded-lg px-4 py-2 text-xs">Try again</button> : undefined} /></div> : empty ? <div className="p-5"><ResourceState state="empty" message="No records match the current backend filters." /></div> : isUsers ? <UsersTable users={usersQuery.data?.rows ?? []} /> : <ValidatedResourceView resource={definition.resource} data={data} />}
      {paginated && state === "ready" ? <div className="flex flex-wrap items-center justify-between gap-2 border-t border-white/[0.07] bg-black/20 px-4 py-3 text-xs text-slate-500"><span className="inline-flex items-center gap-2"><span className="freshness-dot" data-state="ready" aria-hidden="true" />Page {page}{typeof total === "number" ? ` · ${total.toLocaleString("en-KE")} total` : isUsers ? " · filtered total unavailable" : ""}</span><div className="flex gap-2"><button disabled={page <= 1} onClick={() => setParam("page", String(page - 1))} className="focus-ring rounded-lg border border-white/[0.08] px-3 py-1.5 font-semibold text-slate-300 transition hover:border-[#8b75ff]/35 hover:text-white disabled:cursor-not-allowed disabled:opacity-40">Previous</button><button disabled={!hasNext} onClick={() => setParam("page", String(page + 1))} className="focus-ring rounded-lg border border-white/[0.08] px-3 py-1.5 font-semibold text-slate-300 transition hover:border-[#8b75ff]/35 hover:text-white disabled:cursor-not-allowed disabled:opacity-40">Next</button></div></div> : null}
    </section>
  </div>;
}
