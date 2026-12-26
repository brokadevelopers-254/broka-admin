"use client";

import { FormEvent, useMemo, useState } from "react";
import Link from "next/link";
import { PackageSearch, Search } from "lucide-react";

import { useAdminResource } from "@/hooks/use-admin-resource";
import { PageHeader } from "@/components/intelligence/visuals";
import { ResourceState } from "@/components/ui/primitives";
import { SectionCard, ToneTag, btnClass, fmtKesMinor, when } from "./ui";

export const ORDER_VIEWS: Array<{ id: string; label: string }> = [
  { id: "all", label: "All orders" },
  { id: "pending_seller_response", label: "Pending seller responses" },
  { id: "accepted", label: "Accepted orders" },
  { id: "declined", label: "Declined orders" },
  { id: "seller_proposals", label: "Seller proposals" },
  { id: "awaiting_buyer_confirmation", label: "Awaiting buyer confirmation" },
  { id: "preparing", label: "Preparing orders" },
  { id: "dispatched", label: "Dispatched orders" },
  { id: "completed", label: "Completed orders" },
  { id: "cancelled_or_expired", label: "Cancelled or expired" },
  { id: "investigation", label: "Requiring investigation" },
  { id: "payment_problems", label: "Reported payment problems" },
];

const PAGE_SIZE = 25;

export function OrdersWorkspace({
  initialView = "all",
  initialBuyerId = "",
  initialSellerId = "",
  initialStoreId = "",
  initialSearch = "",
  initialSort = "newest",
  initialDateFrom = "",
  initialDateTo = "",
}: {
  initialView?: string;
  initialBuyerId?: string;
  initialSellerId?: string;
  initialStoreId?: string;
  initialSearch?: string;
  initialSort?: string;
  initialDateFrom?: string;
  initialDateTo?: string;
}) {
  const [view, setView] = useState(ORDER_VIEWS.some((v) => v.id === initialView) ? initialView : "all");
  const [searchInput, setSearchInput] = useState(initialSearch);
  const [search, setSearch] = useState(initialSearch);
  const [sort, setSort] = useState(["newest", "oldest", "updated"].includes(initialSort) ? initialSort : "newest");
  const [dateFrom, setDateFrom] = useState(initialDateFrom);
  const [dateTo, setDateTo] = useState(initialDateTo);
  const [page, setPage] = useState(0);
  const [buyerId, setBuyerId] = useState(initialBuyerId);
  const [sellerId, setSellerId] = useState(initialSellerId);
  const [storeId, setStoreId] = useState(initialStoreId);

  const query = useMemo(() => {
    const q = new URLSearchParams({ view, limit: String(PAGE_SIZE), offset: String(page * PAGE_SIZE) });
    if (search) q.set("search", search);
    if (buyerId) q.set("buyer_id", buyerId);
    if (sellerId) q.set("seller_id", sellerId);
    if (storeId) q.set("store_id", storeId);
    if (sort !== "newest") q.set("sort", sort);
    const validRange = !dateFrom || !dateTo || dateFrom <= dateTo;
    if (validRange && /^\d{4}-\d{2}-\d{2}$/.test(dateFrom)) q.set("date_from", `${dateFrom}T00:00:00Z`);
    if (validRange && /^\d{4}-\d{2}-\d{2}$/.test(dateTo)) q.set("date_to", `${dateTo}T23:59:59Z`);
    return q;
  }, [view, search, sort, dateFrom, dateTo, page, buyerId, sellerId, storeId]);

  const entityFilters = [
    { label: "Buyer", value: buyerId, clear: () => setBuyerId("") },
    { label: "Seller", value: sellerId, clear: () => setSellerId("") },
    { label: "Shop", value: storeId, clear: () => setStoreId("") },
  ].filter((f) => Boolean(f.value));

  const orders = useAdminResource("marketplaceOrders", query);

  function submitSearch(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setPage(0);
    setSearch(searchInput.trim());
  }

  return (
    <div className="space-y-5">
      <PageHeader
        eyebrow="Marketplace & Commerce · Orders control centre"
        title="Store orders control centre"
        description="Cross-store oversight of every chat-first order. Administration here never impersonates buyers or sellers, never confirms payments, never moves escrowed funds and never overrides stock reservations."
        icon={<PackageSearch size={18} />}
        actions={<Link href="/investigate" className={btnClass()}>Unified investigation</Link>}
      />

      <SectionCard title="Order queues" subtitle="Each queue is computed from lifecycle status or investigation/payment records. Counts reflect the whole table.">
        <div className="flex flex-wrap gap-2">
          {ORDER_VIEWS.map((item) => (
            <button
              key={item.id}
              type="button"
              onClick={() => { setView(item.id); setPage(0); }}
              className={`rounded-lg border px-3 py-1.5 text-xs transition ${view === item.id ? "border-[#8b75ff] bg-[#8b75ff]/20 text-white" : "border-white/[0.08] bg-black/20 text-slate-300 hover:text-white"}`}
            >
              {item.label}
              {orders.data?.view_counts && typeof orders.data.view_counts[item.id] === "number" ? (
                <span className="ml-1.5 rounded bg-white/10 px-1.5 py-0.5 text-[10px] text-slate-200">{orders.data.view_counts[item.id]}</span>
              ) : null}
            </button>
          ))}
        </div>
        {entityFilters.length ? (
          <div className="mt-3 flex flex-wrap items-center gap-2 text-xs text-slate-300">
            {entityFilters.map((f) => (
              <button key={f.label} type="button" onClick={() => { f.clear(); setPage(0); }} className="rounded-lg border border-[#8b75ff]/40 bg-[#8b75ff]/10 px-3 py-1.5 hover:bg-[#8b75ff]/20">
                {f.label}: <span className="font-mono">{f.value.slice(0, 12)}</span> ×
              </button>
            ))}
          </div>
        ) : null}
        <form onSubmit={submitSearch} className="mt-4 flex flex-wrap items-center gap-3">
          <div className="relative min-w-[200px] flex-1 basis-[260px]">
            <Search size={14} className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-500" />
            <input value={searchInput} onChange={(e) => setSearchInput(e.target.value)} placeholder="Order reference or product name…" aria-label="Search orders" className="h-10 w-full rounded-lg border border-white/[0.09] bg-black/20 pl-9 pr-3 text-xs text-slate-100 placeholder:text-slate-600" />
          </div>
          <select value={sort} onChange={(e) => { setSort(e.target.value); setPage(0); }} aria-label="Sort orders" className="h-10 rounded-lg border border-white/[0.09] bg-black/20 px-3 text-xs text-slate-200">
            <option value="newest">Newest first</option>
            <option value="oldest">Oldest first</option>
            <option value="updated">Recently updated</option>
          </select>
          <label className="flex items-center gap-1.5 text-[11px] text-slate-400">From<input type="date" value={dateFrom} max={dateTo || undefined} onChange={(e) => { setDateFrom(e.target.value); setPage(0); }} aria-label="Orders date from" className="h-10 rounded-lg border border-white/[0.09] bg-black/20 px-2.5 text-xs text-slate-200" /></label>
          <label className="flex items-center gap-1.5 text-[11px] text-slate-400">To<input type="date" value={dateTo} min={dateFrom || undefined} onChange={(e) => { setDateTo(e.target.value); setPage(0); }} aria-label="Orders date to" className="h-10 rounded-lg border border-white/[0.09] bg-black/20 px-2.5 text-xs text-slate-200" /></label>
          <button type="submit" className="h-10 rounded-lg bg-[#8b75ff] px-4 text-xs font-semibold text-white">Search</button>
        </form>
      </SectionCard>

      <SectionCard title={orders.data ? `${orders.data.total} order${orders.data.total === 1 ? "" : "s"} in view` : "Orders"}>
        {orders.isLoading ? (
          <ResourceState state="loading" message="Loading orders…" />
        ) : orders.isError ? (
          <ResourceState state="error" message={orders.error instanceof Error ? orders.error.message : "Unable to load store orders. This workspace requires a backend with Phase 2 endpoints."} action={<button type="button" onClick={() => void orders.refetch()} className={btnClass()}>Retry</button>} />
        ) : !orders.data || orders.data.items.length === 0 ? (
          <ResourceState state="empty" message="No orders in this queue right now." />
        ) : (
          <>
            <div className="overflow-x-auto">
              <table className="w-full min-w-[1100px] text-left text-xs">
                <thead>
                  <tr className="border-b border-white/[0.08] text-[10px] uppercase tracking-[0.12em] text-slate-500">
                    <th className="px-3 py-2">Reference</th>
                    <th className="px-3 py-2">Shop</th>
                    <th className="px-3 py-2">Buyer</th>
                    <th className="px-3 py-2">Seller</th>
                    <th className="px-3 py-2">Items / Total</th>
                    <th className="px-3 py-2">Payment arrangement</th>
                    <th className="px-3 py-2">Status</th>
                    <th className="px-3 py-2">Investigation</th>
                    <th className="px-3 py-2">Placed</th>
                  </tr>
                </thead>
                <tbody>
                  {orders.data.items.map((o) => (
                    <tr key={o.id} className="border-b border-white/[0.04] hover:bg-white/[0.02]">
                      <td className="px-3 py-3"><Link href={`/orders/${o.id}`} className="font-mono font-semibold text-[#a895ff] hover:text-white">{o.reference}</Link></td>
                      <td className="px-3 py-3"><Link href={`/stores/${o.store.id}`} className="text-slate-200 hover:text-white">{o.store.name ?? o.store.id}</Link></td>
                      <td className="px-3 py-3"><Link href={`/users/${o.buyer.id}`} className="text-slate-300 hover:text-white">{o.buyer.name ?? o.buyer.id}</Link></td>
                      <td className="px-3 py-3"><Link href={`/users/${o.seller.id}`} className="text-slate-300 hover:text-white">{o.seller.name ?? o.seller.id}</Link></td>
                      <td className="px-3 py-3 text-slate-200">{o.item_count} line(s)<p className="text-[11px] text-slate-400">{fmtKesMinor(o.display_total_minor)}</p></td>
                      <td className="px-3 py-3 text-slate-300">{(o.payment_arrangement ?? "Not chosen yet").replaceAll("_", " ")}{o.payment_provider ? <p className="text-[11px] text-slate-500">{o.payment_provider}</p> : null}</td>
                      <td className="px-3 py-3"><ToneTag value={o.status} label={o.status.replaceAll("_", " ")} /></td>
                      <td className="px-3 py-3">
                        {o.investigation ? (
                          <div className="flex flex-wrap gap-1">
                            {o.investigation.flagged ? <ToneTag value="under_review" label="Flagged" /> : null}
                            {o.investigation.escalated ? <ToneTag value="suspended" label="Escalated" /> : null}
                            {o.investigation.restriction_kind ? <ToneTag value="restricted" label={o.investigation.restriction_kind.replaceAll("_", " ")} /> : null}
                            {o.investigation.state === "resolved" ? <ToneTag value="resolved" label="Resolved" /> : <ToneTag value="info" label={o.investigation.state} />}
                          </div>
                        ) : o.problem_reported_at ? <ToneTag value="under_review" label="Problem reported" /> : <span className="text-slate-600">—</span>}
                      </td>
                      <td className="px-3 py-3 text-slate-400">{when(o.created_at)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            <div className="mt-4 flex items-center justify-between text-xs text-slate-400">
              <span>Page {page + 1} · {orders.data.total} total</span>
              <div className="flex gap-2">
                <button type="button" disabled={page === 0} onClick={() => setPage((p) => Math.max(0, p - 1))} className="rounded-lg border border-white/10 px-3 py-1.5 disabled:opacity-40">Previous</button>
                <button type="button" disabled={(page + 1) * PAGE_SIZE >= orders.data.total} onClick={() => setPage((p) => p + 1)} className="rounded-lg border border-white/10 px-3 py-1.5 disabled:opacity-40">Next</button>
              </div>
            </div>
          </>
        )}
      </SectionCard>
    </div>
  );
}
