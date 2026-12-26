"use client";

import { Suspense, useEffect, useState } from "react";
import { Activity, Gauge, Workflow } from "lucide-react";

import { PageHeader } from "@/components/intelligence/visuals";
import { StatusBadge } from "@/components/ui/primitives";
import { ResourceWorkspace } from "@/components/dashboard/resource-workspace";
import { IntegrationHealthPanel, JobsMonitoringPanel } from "@/components/operations/jobs-integrations-workspace";

type HealthTab = "probes" | "jobs" | "snapshot";

const TABS: Array<{ id: HealthTab; label: string; icon: typeof Gauge }> = [
  { id: "probes", label: "Live integration probes", icon: Gauge },
  { id: "jobs", label: "Background jobs & workers", icon: Workflow },
  { id: "snapshot", label: "Service health snapshot", icon: Activity },
];

export default function ServiceHealthPage() {
  // Hydration-safe URL sync: initial server and client render both use
  // "probes", then the effect applies ?tab= / ?focus= from window.location.
  const [tab, setTab] = useState<HealthTab>("probes");

  useEffect(() => {
    function applyLocation() {
      const sp = new URLSearchParams(window.location.search);
      const raw = sp.get("tab");
      if (raw === "jobs" || sp.get("focus") === "jobs") setTab("jobs");
      else if (raw === "snapshot") setTab("snapshot");
      else if (raw === "probes") setTab("probes");
    }
    applyLocation();
    window.addEventListener("popstate", applyLocation);
    return () => window.removeEventListener("popstate", applyLocation);
  }, []);

  function switchTab(next: HealthTab) {
    setTab(next);
    const url = new URL(window.location.href);
    if (next === "probes") url.searchParams.delete("tab");
    else url.searchParams.set("tab", next);
    window.history.replaceState(window.history.state, "", url.pathname + url.search);
  }

  return (
    <div className="space-y-6">
      <PageHeader
        accent="cyan"
        eyebrow="System & Security"
        title="Service health & integrations"
        description="Real health checks against the database, Redis, SMS, email, mobile push, browser push and AI providers — plus background job loops, task failures and ARQ queue backlog."
        actions={<StatusBadge tone="info">Read-only probes · no external messages sent</StatusBadge>}
      />

      <div role="tablist" aria-label="Service health views" className="flex flex-wrap gap-2">
        {TABS.map((item) => {
          const Icon = item.icon;
          const selected = tab === item.id;
          return (
            <button
              key={item.id}
              type="button"
              role="tab"
              aria-selected={selected}
              onClick={() => switchTab(item.id)}
              className={`focus-ring inline-flex items-center gap-2 rounded-lg border px-3.5 py-2 text-xs font-semibold transition ${
                selected ? "border-[#8b75ff]/60 bg-[#8b75ff]/15 text-white" : "border-white/10 bg-white/[0.03] text-slate-400 hover:text-white"
              }`}
            >
              <Icon size={14} aria-hidden="true" />
              {item.label}
            </button>
          );
        })}
      </div>

      {tab === "probes" ? <IntegrationHealthPanel /> : null}
      {tab === "jobs" ? <JobsMonitoringPanel /> : null}
      {tab === "snapshot" ? (
        <Suspense fallback={null}>
          <ResourceWorkspace slug={["service-health"]} />
        </Suspense>
      ) : null}
    </div>
  );
}
