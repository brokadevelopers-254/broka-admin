"use client";

import Link from "next/link";
import { Suspense } from "react";
import { useSearchParams } from "next/navigation";

import { IntelligenceView } from "@/components/intelligence/intelligence-view";
import { PlatformIntelligenceWorkspace } from "@/components/intelligence/platform-intelligence-workspace";
import { PageHeader } from "@/components/intelligence/visuals";
import { BrainCircuit } from "lucide-react";

function IntelligenceRouteInner() {
  // useSearchParams is typed string|null when outside a Next router (unit tests
  // that render the inner component directly); treat null as empty.
  const rawParams = useSearchParams();
  const params = rawParams ? new URLSearchParams(rawParams.toString()) : new URLSearchParams();
  const tabParam = params.get("tab");
  const showDemand = tabParam === "demand";
  const initialSection = tabParam === "historical"
    ? "historical"
    : tabParam === "platform"
      ? "users"
      : tabParam && ["users", "commerce", "marketplace", "financial", "zeno", "operational"].includes(tabParam)
        ? tabParam
        : undefined;

  if (showDemand) {
    return (
      <div className="space-y-5">
        <div className="flex flex-wrap items-center gap-2 text-xs">
          <Link href="/intelligence?tab=platform" className="focus-ring rounded-lg border border-white/10 bg-white/[0.03] px-3 py-2 font-semibold text-slate-300 hover:text-white">← Back to Platform intelligence (A–F &amp; historical)</Link>
        </div>
        <Suspense fallback={null}><IntelligenceView /></Suspense>
      </div>
    );
  }

  return (
    <div className="space-y-6">
      <PageHeader
        accent="cyan"
        eyebrow="Consolidated analytics"
        title="Platform intelligence"
        description="Six consolidated analytical dimensions — users, commerce, marketplace, financial, Zeno AI and operations — plus seven historical series. Unmeasured figures are shown as unavailable or gaps, never as zeros."
        icon={<BrainCircuit size={14} />}
      />
      <div className="flex flex-wrap items-center gap-2 text-xs">
        <span className="rounded-lg border border-[#8b75ff]/40 bg-[#8b75ff]/10 px-3 py-1.5 font-semibold text-[#ded8ff]">Platform intelligence (A–F + historical)</span>
        <Link href="/intelligence?tab=demand" className="focus-ring rounded-lg border border-white/10 bg-white/[0.03] px-3 py-1.5 font-semibold text-slate-300 hover:text-white">Business intelligence (demand &amp; supply)</Link>
      </div>
      <PlatformIntelligenceWorkspace initialSection={initialSection ?? "users"} />
    </div>
  );
}

export default function IntelligencePage() {
  return (
    <Suspense fallback={null}>
      <IntelligenceRouteInner />
    </Suspense>
  );
}
