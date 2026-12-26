"use client";

import { useEffect, useMemo, useState } from "react";
import {
  Activity,
  AlertCircle,
  AlertTriangle,
  ChevronLeft,
  ChevronRight,
  Cpu,
  Eye,
  Megaphone,
  Plus,
  RefreshCw,
  Search,
  Sparkles,
  Users,
  Wrench,
  X,
} from "lucide-react";

import { StatusBadge, UnavailablePanel } from "@/components/ui/primitives";
import { PageHeader } from "@/components/intelligence/visuals";
import { isEndpointMissing, useAdminCommunications } from "@/hooks/use-admin-resource";
import { useDebouncedValue } from "@/hooks/use-debounced-value";
import type {
  CommunicationOut,
  CommunicationSeverity,
  CommunicationStatus,
  CommunicationType,
} from "@/lib/api/schemas";
import { buildCommunicationListParams } from "@/lib/communications/search";
import { formatDateOnly } from "@/lib/format";
import { CommunicationFormDialog } from "@/components/dashboard/communications/communication-form-dialog";
import { CommunicationDetailDialog } from "@/components/dashboard/communications/communication-detail-dialog";
import { WorkerDiagnosticsDialog } from "@/components/dashboard/communications/worker-diagnostics-dialog";
import { DeliveryMonitoringPanel } from "@/components/dashboard/communications/delivery-monitoring-panel";

export default function CommunicationsPage() {
  const [tab, setTab] = useState<"feed" | "deliveries">("feed");
  // Filters & Pagination
  const [searchQuery, setSearchQuery] = useState("");
  const [statusFilter, setStatusFilter] = useState<CommunicationStatus | "all">("all");
  const [typeFilter, setTypeFilter] = useState<CommunicationType | "all">("all");
  const [severityFilter, setSeverityFilter] = useState<CommunicationSeverity | "all">("all");
  const [channelFilter, setChannelFilter] = useState<"all" | "in_app" | "push">("all");
  const [page, setPage] = useState(0);
  const pageSize = 15;
  const debouncedSearch = useDebouncedValue(searchQuery, 300);

  // Dialog states
  const [isFormOpen, setIsFormOpen] = useState(false);
  const [isDiagnosticsOpen, setIsDiagnosticsOpen] = useState(false);
  const [selectedCommId, setSelectedCommId] = useState<string | null>(null);
  const [commToEdit, setCommToEdit] = useState<CommunicationOut | null>(null);

  // Hydration-safe URL filter hydration (supports /communications?channel=push,
  // ?type=announcement and ?tab=deliveries without requiring router mocks).
  useEffect(() => {
    function applyLocation() {
      const sp = new URLSearchParams(window.location.search);
      setTab(sp.get("tab") === "deliveries" ? "deliveries" : "feed");
      const ch = sp.get("channel");
      setChannelFilter(ch === "push" || ch === "in_app" ? ch : "all");
      const ty = sp.get("type");
      if (ty === "announcement" || ty === "maintenance" || ty === "incident" || ty === "product_update") setTypeFilter(ty);
      const st = sp.get("status");
      if (st && ["draft", "scheduled", "publishing", "published", "completed", "cancelled", "failed"].includes(st)) setStatusFilter(st as CommunicationStatus);
    }
    applyLocation();
    window.addEventListener("popstate", applyLocation);
    return () => window.removeEventListener("popstate", applyLocation);
  }, []);

  const queryParams = useMemo(() => {
    const base = buildCommunicationListParams({
      page,
      pageSize,
      search: debouncedSearch,
      status: statusFilter,
      communicationType: typeFilter,
      severity: severityFilter,
    });
    if (channelFilter !== "all") base.set("channel", channelFilter);
    return base;
  }, [channelFilter, debouncedSearch, page, pageSize, severityFilter, statusFilter, typeFilter]);

  const { data, isLoading, isError, error, refetch, isFetching } = useAdminCommunications(queryParams, tab === "feed");

  const items = data?.items ?? [];

  const hasActiveFilters = statusFilter !== "all" || typeFilter !== "all" || severityFilter !== "all" || channelFilter !== "all" || Boolean(searchQuery);

  function clearAllFilters() {
    setStatusFilter("all");
    setTypeFilter("all");
    setSeverityFilter("all");
    setChannelFilter("all");
    setSearchQuery("");
    setPage(0);
  }

  function switchTab(nextTab: "feed" | "deliveries") {
    setTab(nextTab);
    const url = new URL(window.location.href);
    if (nextTab === "deliveries") url.searchParams.set("tab", "deliveries");
    else url.searchParams.delete("tab");
    window.history.replaceState(window.history.state, "", url.pathname + url.search);
  }

  function handleCreateDraft() {
    setCommToEdit(null);
    setIsFormOpen(true);
  }

  function handleEditDraft(comm: CommunicationOut) {
    setSelectedCommId(null);
    setCommToEdit(comm);
    setIsFormOpen(true);
  }

  function getStatusTone(status: string): "neutral" | "info" | "warning" | "success" | "danger" {
    switch (status) {
      case "draft":
        return "neutral";
      case "scheduled":
        return "info";
      case "publishing":
        return "warning";
      case "published":
      case "completed":
        return "success";
      case "cancelled":
        return "neutral";
      case "failed":
        return "danger";
      default:
        return "neutral";
    }
  }

  function getTypeIcon(type: string) {
    switch (type) {
      case "incident":
        return <AlertTriangle size={14} className="text-amber-400" />;
      case "maintenance":
        return <Wrench size={14} className="text-cyan-400" />;
      case "product_update":
        return <Sparkles size={14} className="text-purple-400" />;
      default:
        return <Megaphone size={14} className="text-emerald-400" />;
    }
  }

  // Handle missing backend endpoint (404)
  if (isEndpointMissing(error)) {
    return (
      <div className="space-y-6">
        <PageHeader
          accent="azure"
          eyebrow="Live feed"
          title="Service communications"
          icon={<Megaphone size={14} />}
          description="Manage announcements, maintenance notices, incidents and product updates. View durable delivery ledgers, provider acceptance, in-app reads and worker diagnostics."
          actions={<StatusBadge tone="warning">Backend Upgrade Required</StatusBadge>}
        />

        <UnavailablePanel
          title="Service Communications API not served by backend"
          detail="The verified communications contracts (GET/POST/PATCH /admin/communications) are not available in the deployed backend instance. Upgrade the BROKA API backend to enable live communications management."
          action={
            <span className="inline-flex items-center gap-2 text-xs font-semibold text-amber-200">
              <AlertCircle size={14} />
              Requires backend service_communications domain support
            </span>
          }
        />
      </div>
    );
  }

  return (
    <div className="space-y-6">
      {/* Workspace Header */}
      <PageHeader
        accent="azure"
        eyebrow="Live feed"
        title="Service communications"
        icon={<Megaphone size={14} />}
        description="Manage announcements, maintenance notices, incidents and product updates. View durable delivery ledgers, provider acceptance, in-app reads and worker diagnostics."
        actions={<>
          <button
            onClick={() => setIsDiagnosticsOpen(true)}
            className="deck-button focus-ring gap-1.5 px-3.5 py-2 text-xs"
          >
            <Cpu size={15} className="text-[#a895ff]" />
            Worker Diagnostics
          </button>
          <button
            onClick={handleCreateDraft}
            className="deck-button focus-ring gap-1.5 px-4 py-2 text-xs"
          >
            <Plus size={15} />
            New Communication
          </button>
        </>}
      />

      <div role="tablist" aria-label="Communications views" className="flex flex-wrap gap-2">
        <button
          type="button"
          role="tab"
          aria-selected={tab === "feed"}
          onClick={() => switchTab("feed")}
          className={`focus-ring inline-flex items-center gap-2 rounded-lg border px-3.5 py-2 text-xs font-semibold transition ${tab === "feed" ? "border-[#8b75ff]/60 bg-[#8b75ff]/15 text-white" : "border-white/10 bg-white/[0.03] text-slate-400 hover:text-white"}`}
        >
          <Megaphone size={14} aria-hidden="true" />
          Announcements &amp; notices
        </button>
        <button
          type="button"
          role="tab"
          aria-selected={tab === "deliveries"}
          onClick={() => switchTab("deliveries")}
          className={`focus-ring inline-flex items-center gap-2 rounded-lg border px-3.5 py-2 text-xs font-semibold transition ${tab === "deliveries" ? "border-[#8b75ff]/60 bg-[#8b75ff]/15 text-white" : "border-white/10 bg-white/[0.03] text-slate-400 hover:text-white"}`}
        >
          <Activity size={14} aria-hidden="true" />
          Delivery monitoring
        </button>
      </div>

      {tab === "deliveries" ? <DeliveryMonitoringPanel /> : null}

      {/* Filter and Search Bar */}
      {tab === "feed" ? (<>
      <div className="nx-panel relative p-3.5 text-xs">
        <div className="flex flex-col md:flex-row md:items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-2.5 flex-1">
          {/* Search */}
          <div className="relative min-w-[200px] flex-1 max-w-xs">
            <Search size={14} className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-500" />
            <input
              type="text"
              placeholder="Search titles across all pages..."
              aria-label="Search communication titles"
              maxLength={100}
              value={searchQuery}
              onChange={(e) => {
                setSearchQuery(e.target.value);
                setPage(0);
              }}
              className="w-full rounded-xl border border-white/10 bg-[#080a14] pl-9 pr-3 py-1.5 text-xs text-slate-200 placeholder-slate-500 outline-none transition focus:border-[#8b75ff] focus:bg-[#0b0e1a]"
            />
          </div>

          {/* Status Filter */}
          <select
            value={statusFilter}
            onChange={(e) => {
              setStatusFilter(e.target.value as CommunicationStatus | "all");
              setPage(0);
            }}
            className="rounded-xl border border-white/10 bg-[#080a14] px-3 py-1.5 text-xs text-slate-300 outline-none focus:border-[#8b75ff]"
          >
            <option value="all">All Statuses</option>
            <option value="draft">Draft</option>
            <option value="scheduled">Scheduled</option>
            <option value="publishing">Publishing</option>
            <option value="published">Published</option>
            <option value="completed">Completed</option>
            <option value="cancelled">Cancelled</option>
            <option value="failed">Failed</option>
          </select>

          {/* Type Filter */}
          <select
            value={typeFilter}
            onChange={(e) => {
              setTypeFilter(e.target.value as CommunicationType | "all");
              setPage(0);
            }}
            className="rounded-xl border border-white/10 bg-[#080a14] px-3 py-1.5 text-xs text-slate-300 outline-none focus:border-[#8b75ff]"
          >
            <option value="all">All Types</option>
            <option value="announcement">Announcement</option>
            <option value="maintenance">Maintenance</option>
            <option value="incident">Incident</option>
            <option value="product_update">Product Update</option>
          </select>

          {/* Severity Filter */}
          <select
            value={severityFilter}
            onChange={(e) => {
              setSeverityFilter(e.target.value as CommunicationSeverity | "all");
              setPage(0);
            }}
            className="rounded-xl border border-white/10 bg-[#080a14] px-3 py-1.5 text-xs text-slate-300 outline-none focus:border-[#8b75ff]"
          >
            <option value="all">All Severities</option>
            <option value="low">Low</option>
            <option value="normal">Normal</option>
            <option value="high">High</option>
            <option value="critical">Critical</option>
          </select>

          {/* Channel Filter */}
          <select
            value={channelFilter}
            onChange={(e) => {
              setChannelFilter(e.target.value as "all" | "in_app" | "push");
              setPage(0);
            }}
            aria-label="Channel filter"
            className="rounded-xl border border-white/10 bg-[#080a14] px-3 py-1.5 text-xs text-slate-300 outline-none focus:border-[#8b75ff]"
          >
            <option value="all">All Channels</option>
            <option value="in_app">In-app feed</option>
            <option value="push">Mobile push</option>
          </select>

          {hasActiveFilters && (
            <button
              onClick={clearAllFilters}
              className="flex items-center gap-1 rounded-lg px-2.5 py-1.5 text-[11px] font-semibold text-slate-400 hover:bg-white/5 hover:text-slate-200"
            >
              <X size={12} />
              Clear filters
            </button>
          )}
        </div>

        <div className="flex items-center gap-2 shrink-0">
          <button
            onClick={() => refetch()}
            disabled={isFetching}
            className="flex items-center gap-1.5 rounded-lg border border-white/10 bg-white/[0.03] px-2.5 py-1.5 text-xs text-slate-300 hover:bg-white/5 transition"
          >
            <RefreshCw size={12} className={isFetching ? "animate-spin" : ""} />
            <span>Refresh</span>
          </button>
        </div>
        </div>
      </div>

      {/* Main Content Area */}
      {isLoading ? (
        <div className="nx-panel relative overflow-hidden py-24 text-center" aria-busy="true">
          <RefreshCw size={24} className="relative mx-auto animate-spin text-[#8b75ff]" />
          <p className="relative mt-3 text-xs text-slate-400">Loading communications ledger from the BROKA API...</p>
        </div>
      ) : isError ? (
        <div className="nx-panel relative border-rose-400/25 bg-rose-400/[0.07] p-6 text-center text-xs deck-enter">
          <AlertCircle size={28} className="mx-auto text-rose-400 mb-2" />
          <h3 className="font-semibold text-rose-200">Failed to load communications</h3>
          <p className="mt-1 text-slate-400">
            {error instanceof Error ? error.message : "The communications API could not be reached."}
          </p>
          <button
            onClick={() => refetch()}
            className="mt-4 rounded-lg bg-white/10 px-4 py-2 text-xs font-semibold text-white hover:bg-white/20"
          >
            Try Again
          </button>
        </div>
      ) : items.length === 0 ? (
        <div className="nx-panel relative p-12 text-center text-xs deck-enter">
          <Megaphone size={32} className="relative mx-auto text-slate-600 mb-3" />
          <h3 className="font-semibold text-slate-200 text-sm">No communications found</h3>
          <p className="mt-1 text-slate-400 max-w-sm mx-auto">
            {hasActiveFilters
              ? "No communication records match your current filter selections. Try clearing your filters."
              : "No service communications have been created yet. Click 'New Communication' to draft your first notice."}
          </p>
          {hasActiveFilters ? (
            <button
              onClick={clearAllFilters}
              className="mt-4 rounded-lg bg-white/10 px-4 py-2 text-xs font-semibold text-slate-200 hover:bg-white/20"
            >
              Clear All Filters
            </button>
          ) : (
            <button
              onClick={handleCreateDraft}
              className="mt-4 rounded-lg bg-[#8b75ff] px-4 py-2 text-xs font-semibold text-white hover:bg-[#7a64ee]"
            >
              Draft Communication
            </button>
          )}
        </div>
      ) : (
        <div className="space-y-4">
          <div
            key={`${page}-${statusFilter}-${typeFilter}-${severityFilter}-${debouncedSearch}`}
            className="grid gap-3"
          >
            {items.map((item, index) => {
              const accent =
                item.severity === "critical"
                  ? "rose"
                  : item.severity === "high" || item.communication_type === "incident"
                    ? "amber"
                    : item.communication_type === "maintenance"
                      ? "cyan"
                      : item.communication_type === "product_update"
                        ? "violet"
                        : "emerald";
              const titleHoverClass =
                accent === "rose"
                  ? "group-hover:text-rose-200"
                  : accent === "amber"
                    ? "group-hover:text-amber-200"
                    : accent === "cyan"
                      ? "group-hover:text-[#7ceeff]"
                      : accent === "emerald"
                        ? "group-hover:text-emerald-200"
                        : "group-hover:text-[#c9beff]";
              return (
              <article
                key={item.id}
                onClick={() => setSelectedCommId(item.id)}
                data-accent={accent}
                data-testid="communication-list-item"
                style={{ ["--stagger-index" as string]: index }}
                className="nx-comm-card group nx-panel relative cursor-pointer overflow-hidden p-4 sm:p-5"
              >
                <span className="pointer-events-none absolute inset-x-0 top-0 h-px bg-gradient-to-r from-transparent via-[#8b75ff]/45 to-transparent transition-opacity duration-200 group-hover:via-[#00D4FF]/70 group-hover:opacity-100" aria-hidden="true" />
                <span className="pointer-events-none absolute -left-24 -top-24 h-48 w-48 rounded-full bg-[radial-gradient(circle,rgb(var(--comm-rgb)/0.16),transparent_68%)] opacity-0 transition-opacity duration-300 group-hover:opacity-100" aria-hidden="true" />
                <div className="relative flex flex-col lg:flex-row lg:items-center lg:justify-between gap-4">
                  {/* Left Column: Badges & Content */}
                  <div className="space-y-2 flex-1">
                    <div className="flex flex-wrap items-center gap-2 text-xs">
                      <span className="flex items-center gap-1.5 rounded-md border border-white/10 bg-white/[0.03] px-2 py-0.5 text-[11px] font-medium text-slate-300 transition-colors duration-200 group-hover:border-white/20 group-hover:bg-white/[0.06]">
                        {getTypeIcon(item.communication_type)}
                        <span className="capitalize">{item.communication_type.replace("_", " ")}</span>
                      </span>
                      <StatusBadge tone={item.severity === "critical" ? "danger" : item.severity === "high" ? "warning" : "info"}>
                        {item.severity.toUpperCase()}
                      </StatusBadge>
                      <StatusBadge tone={item.communication_type === "incident" && item.status === "completed" ? "warning" : getStatusTone(item.status)}>
                        {item.communication_type === "incident" && item.status === "completed"
                          ? "DELIVERY COMPLETE"
                          : item.status.toUpperCase()}
                      </StatusBadge>
                      <span className="font-mono text-[11px] text-slate-500">v{item.version}</span>
                    </div>

                    <div>
                      <h3 className={`font-display text-base font-semibold text-white transition-colors duration-200 ${titleHoverClass}`}>
                        {item.title}
                      </h3>
                      <p className="mt-1 line-clamp-2 text-xs text-slate-400 leading-relaxed font-sans transition-colors duration-200 group-hover:text-slate-300">
                        {item.body}
                      </p>
                    </div>

                    <div className="flex flex-wrap items-center gap-4 text-[11px] text-slate-500 pt-1">
                      <span className="flex items-center gap-1 text-slate-400">
                        <Users size={12} className="text-[#a895ff]" />
                        Audience: <strong className="text-slate-300 capitalize">{String(item.audience.kind ?? "all")}</strong>
                        {item.audience_count !== null && (
                          <span className="text-slate-500 font-mono">({item.audience_count.toLocaleString("en-KE")})</span>
                        )}
                      </span>
                      <span>
                        Channels: <strong className="text-slate-300">{item.channels.join(", ")}</strong>
                      </span>
                      {!item.push_available && item.channels.includes("push") && (
                        <span className="flex items-center gap-1 text-amber-300 font-medium">
                          <AlertTriangle size={12} />
                          FCM push not configured
                        </span>
                      )}
                    </div>
                  </div>

                  {/* Right Column: Timestamps & Action */}
                  <div className="flex flex-col sm:flex-row lg:flex-col items-start lg:items-end justify-between gap-3 text-xs shrink-0 border-t border-white/[0.04] lg:border-t-0 pt-3 lg:pt-0">
                    <div className="text-[11px] text-slate-400 space-y-0.5 lg:text-right">
                      <div>Created: {formatDateOnly(item.created_at)}</div>
                      {item.scheduled_at && (
                        <div className="text-cyan-300">Scheduled: {formatDateOnly(item.scheduled_at)}</div>
                      )}
                      {item.published_at && (
                        <div className="text-emerald-300">Published: {formatDateOnly(item.published_at)}</div>
                      )}
                      {item.completed_at && (
                        <div className="text-slate-400">
                          {item.communication_type === "incident" ? "Delivery completed" : "Completed"}: {formatDateOnly(item.completed_at)}
                        </div>
                      )}
                    </div>

                    <button
                      onClick={(e) => {
                        e.stopPropagation();
                        setSelectedCommId(item.id);
                      }}
                      className="nx-comm-card-cta focus-ring flex items-center gap-1.5 rounded-lg border border-white/10 bg-white/[0.04] px-3 py-1.5 text-xs font-semibold text-slate-200"
                    >
                      <Eye size={13} className="transition-transform duration-200 group-hover:scale-110" />
                      View Details &amp; Ledger
                    </button>
                  </div>
                </div>
              </article>
              );
            })}
          </div>

          {/* Pagination Controls */}
          <div className="flex flex-wrap items-center justify-between gap-2 border-t border-white/[0.07] pt-4 text-xs text-slate-400">
            <span>
              Showing {items.length} of {data?.total ?? 0} communications
            </span>
            <div className="flex items-center gap-2">
              <button
                onClick={() => setPage(Math.max(0, page - 1))}
                disabled={page === 0 || isLoading}
                className="focus-ring flex items-center gap-1 rounded-lg border border-white/10 bg-white/[0.02] px-2.5 py-1.5 transition hover:border-[#8b75ff]/35 hover:bg-white/5 disabled:opacity-30"
              >
                <ChevronLeft size={14} />
                Previous
              </button>
              <span className="font-mono text-[11px] px-2">
                Page {page + 1} of {Math.max(1, Math.ceil((data?.total ?? 0) / pageSize))}
              </span>
              <button
                onClick={() => setPage(page + 1)}
                disabled={(page + 1) * pageSize >= (data?.total ?? 0) || isLoading}
                className="focus-ring flex items-center gap-1 rounded-lg border border-white/10 bg-white/[0.02] px-2.5 py-1.5 transition hover:border-[#8b75ff]/35 hover:bg-white/5 disabled:opacity-30"
              >
                Next
                <ChevronRight size={14} />
              </button>
            </div>
          </div>
        </div>
      )}

      </>) : null}

      {/* Detail Dialog */}
      {selectedCommId && (
        <CommunicationDetailDialog
          communicationId={selectedCommId}
          isOpen={Boolean(selectedCommId)}
          onClose={() => setSelectedCommId(null)}
          onEditDraft={handleEditDraft}
          onRefreshOverview={() => refetch()}
        />
      )}

      {/* Form Dialog (Create / Edit) */}
      {isFormOpen && (
        <CommunicationFormDialog
          isOpen={isFormOpen}
          onClose={() => {
            setIsFormOpen(false);
            setCommToEdit(null);
          }}
          onSaved={() => refetch()}
          communicationToEdit={commToEdit}
        />
      )}

      {/* Worker Diagnostics Dialog */}
      {isDiagnosticsOpen && (
        <WorkerDiagnosticsDialog
          isOpen={isDiagnosticsOpen}
          onClose={() => setIsDiagnosticsOpen(false)}
        />
      )}
    </div>
  );
}
