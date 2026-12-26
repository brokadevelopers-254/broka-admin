import { InvestigateWorkspace } from "@/components/dashboard/marketplace/investigate-workspace";

export default async function InvestigatePage({ searchParams }: { searchParams: Promise<{ q?: string }> }) {
  const sp = await searchParams;
  const q = typeof sp.q === "string" ? sp.q.slice(0, 100) : "";
  return <InvestigateWorkspace key={q} initialQuery={q} />;
}
