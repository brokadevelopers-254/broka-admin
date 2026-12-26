import { EscrowProvidersWorkspace } from "@/components/dashboard/marketplace/escrow-providers-workspace";

export default async function EscrowProvidersPage({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const sp = await searchParams;
  const selected = typeof sp.selected === "string" && sp.selected.length <= 64 ? sp.selected : "";
  return <EscrowProvidersWorkspace key={selected || "all"} initialSelectedId={selected} />;
}
