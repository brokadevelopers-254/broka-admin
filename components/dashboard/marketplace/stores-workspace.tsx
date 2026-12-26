"use client";

import { FormEvent, useMemo, useState } from "react";
import Link from "next/link";
import { Building2, Search } from "lucide-react";

import { useAdminResource } from "@/hooks/use-admin-resource";
import { PageHeader } from "@/components/intelligence/visuals";
import { ResourceState } from "@/components/ui/primitives";
import { SectionCard, ToneTag, when } from "./ui";

const PAGE_SIZE = 25;

export function StoresWorkspace({
  initialOwnerId = "",
  initialSearch = "",
  initialSort = "newest",
  initialDateFrom = "",
  initialDateTo = "",
}: {
  initialOwnerId?: string;
  initialSearch?: string;
  initialSort?: string;
  initialDateFrom?: string;
  initialDateTo?: string;
}) {
  const [searchInput, setSearchInput] = useState(initialSearch);
  const [search, setSearch] = useState(initialSearch);
  const [sort, setSort] = useState(["newest", "oldest", "name"].includes(initialSort) ? initialSort : "newest");
  const [dateFrom, setDateFrom] = useState(initialDateFrom);
  const [dateTo, setDateTo] = useState(initialDateTo);
  const [status, setStatus] = useState("all");
  const [attention, setAttention] = useState("all");
  const [ordersPaused, setOrdersPaused] = useState("all");
  const [page, setPage] = useState(0);
  const [ownerId, setOwnerId] = useState(initialOwnerId);

  const query = useMemo(() => {
    const q = new URLSearchParams({ limit: String(PAGE_SIZE), offset: String(page * PAGE_SIZE) });
    if (search) q.set("search", search);
    if (ownerId) q.set("owner_id", ownerId);
    if (status !== "all") q.set("status", status);
    if (attention !== "all") q.set("attention", attention);
    if (ordersPaused !== "all") q.set("orders_paused", ordersPaused === "paused" ? "true" : "false");
    if (sort !== "newest") q.set("sort", sort);
    const validRange = !dateFrom || !dateTo || dateFrom <= dateTo;
    if (validRange && /^\d{4}-\d{2}-\d{2}$/.test(dateFrom)) q.set("date_from", `${dateFrom}T00:00:00Z`);
    if (validRange && /^\d{4}-\d{2}-\d{2}$/.test(dateTo)) q.set("date_to", `${dateTo}T23:59:59Z`);
    return q;
  }, [search, status, attention, ordersPaused, sort, dateFrom, dateTo, page, ownerId]);

  const storesQuery = useAdminResource("marketplaceStores", query);

  function submitSearch(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setPage(0);
    setSearch(searchInput.trim());
  }

  return (
    <div className="space-y-5">
      <PageHeader
        eyebrow="Marketplace & Commerce · Shops"
        title="Online shops"
        description="Store-level moderation across every registered shop. Store restrictions never suspend the owner's account, and an owner's own open/pause toggles stay distinct from administrative actions."
        icon={<Building2 size={18} />}
        actions={
          <Link href="/investigate" className="rounded-lg border border-white/10 bg-white/[0.03] px-3 py-2 text-xs text-slate-200 hover:text-white">Unified investigation</Link>
        }
      />

      <SectionCard title="Shop directory" subtitle="Search by shop name, owner, category or location. Filters narrow on the server.">
        {ownerId ? (
          <div className="mb-3 flex flex-wrap items-center gap-3 text-xs text-slate-300">
            <span className="rounded-lg border border-[#8b75ff]/40 bg-[#8b75ff]/10 px-3 py-1.5">Filtered to owner <code className="font-mono">{ownerId}</code></span>
            <button type="button" onClick={() => { setOwnerId(""); setPage(0); }} className="text-[#a895ff] hover:text-white">Clear owner filter</button>
          </div>
        ) : null}
        <form onSubmit={submitSearch} className="flex flex-wrap items-center gap-3">
          <div className="relative min-w-[200px] flex-1 basis-[260px]">
            <Search size={14} className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-500" />
            <input
              value={searchInput}
              onChange={(event) => setSearchInput(event.target.value)}
              placeholder="Shop name, owner, category, county…"
              aria-label="Search shops"
              className="h-10 w-full rounded-lg border border-white/[0.09] bg-black/20 pl-9 pr-3 text-xs text-slate-100 placeholder:text-slate-600"
            />
          </div>
          <select value={status} onChange={(e) => { setStatus(e.target.value); setPage(0); }} aria-label="Admin status filter" className="h-10 rounded-lg border border-white/[0.09] bg-black/20 px-3 text-xs text-slate-200">
            <option value="all">All moderation statuses</option>
            <option value="active">Not suspended</option>
            <option value="suspended">Suspended</option>
          </select>
          <select value={attention} onChange={(e) => { setAttention(e.target.value); setPage(0); }} aria-label="Attention filter" className="h-10 rounded-lg border border-white/[0.09] bg-black/20 px-3 text-xs text-slate-200">
            <option value="all">All activity signals</option>
            <option value="inactive">Inactive shops</option>
            <option value="suspicious">Suspicious / reported</option>
          </select>
          <select value={ordersPaused} onChange={(e) => { setOrdersPaused(e.target.value); setPage(0); }} aria-label="Order pause filter" className="h-10 rounded-lg border border-white/[0.09] bg-black/20 px-3 text-xs text-slate-200">
            <option value="all">All order-pause states</option>
            <option value="paused">Admin order pause</option>
            <option value="accepting">Not paused by admin</option>
          </select>
          <select value={sort} onChange={(e) => { setSort(e.target.value); setPage(0); }} aria-label="Sort shops" className="h-10 rounded-lg border border-white/[0.09] bg-black/20 px-3 text-xs text-slate-200">
            <option value="newest">Newest first</option>
            <option value="oldest">Oldest first</option>
            <option value="name">Name A–Z</option>
          </select>
          <label className="flex items-center gap-1.5 text-[11px] text-slate-400">From<input type="date" value={dateFrom} max={dateTo || undefined} onChange={(e) => { setDateFrom(e.target.value); setPage(0); }} aria-label="Shops date from" className="h-10 rounded-lg border border-white/[0.09] bg-black/20 px-2.5 text-xs text-slate-200" /></label>
          <label className="flex items-center gap-1.5 text-[11px] text-slate-400">To<input type="date" value={dateTo} min={dateFrom || undefined} onChange={(e) => { setDateTo(e.target.value); setPage(0); }} aria-label="Shops date to" className="h-10 rounded-lg border border-white/[0.09] bg-black/20 px-2.5 text-xs text-slate-200" /></label>
          <button type="submit" className="h-10 rounded-lg bg-[#8b75ff] px-4 text-xs font-semibold text-white">Search</button>
        </form>
      </SectionCard>

      <SectionCard title={storesQuery.data ? `${storesQuery.data.total} shop${storesQuery.data.total === 1 ? "" : "s"}` : "Shops"}>
        {storesQuery.isLoading ? (
          <ResourceState state="loading" message="Loading shops…" />
        ) : storesQuery.isError ? (
          <ResourceState
            state="error"
            message={storesQuery.error instanceof Error ? storesQuery.error.message : "Unable to load shops. This workspace needs a backend with Phase 2 marketplace endpoints."}
            action={<button type="button" onClick={() => void storesQuery.refetch()} className="rounded-lg border border-white/10 px-3 py-1.5 text-xs text-slate-200">Retry</button>}
          />
        ) : !storesQuery.data || storesQuery.data.items.length === 0 ? (
          <ResourceState state="empty" message="No shops match these filters." />
        ) : (
          <>
            <div className="overflow-x-auto">
              <table className="w-full min-w-[980px] text-left text-xs">
                <thead>
                  <tr className="border-b border-white/[0.08] text-[10px] uppercase tracking-[0.12em] text-slate-500">
                    <th className="px-3 py-2">Shop</th>
                    <th className="px-3 py-2">Owner</th>
                    <th className="px-3 py-2">Location / Category</th>
                    <th className="px-3 py-2">Listings</th>
                    <th className="px-3 py-2">Orders</th>
                    <th className="px-3 py-2">Complaints</th>
                    <th className="px-3 py-2">Status</th>
                    <th className="px-3 py-2">Joined</th>
                  </tr>
                </thead>
                <tbody>
                  {storesQuery.data.items.map((shop) => (
                    <tr key={shop.id} className="border-b border-white/[0.04] hover:bg-white/[0.02]">
                      <td className="px-3 py-3">
                        <Link href={`/stores/${shop.id}`} className="font-semibold text-slate-100 hover:text-[#c9beff]">{shop.name}</Link>
                        <p className="mt-0.5 text-[11px] text-slate-500">@{shop.slug}</p>
                      </td>
                      <td className="px-3 py-3">
                        <Link href={`/users/${shop.owner.id}`} className="text-[#a895ff] hover:text-white">{shop.owner.name ?? "Unknown owner"}</Link>
                        {shop.owner.account_status && shop.owner.account_status !== "active" ? <p className="mt-0.5 text-[11px] text-amber-300">Account: {shop.owner.account_status}</p> : null}
                      </td>
                      <td className="px-3 py-3 text-slate-300">
                        <p>{[shop.county, shop.subcounty].filter(Boolean).join(" · ") || shop.location_description || "—"}</p>
                        <p className="text-[11px] text-slate-500">{shop.category ?? "General"}</p>
                      </td>
                      <td className="px-3 py-3 text-slate-200">{shop.counts.active_listings} active / {shop.counts.listings} total</td>
                      <td className="px-3 py-3 text-slate-200">{shop.counts.open_orders} open / {shop.counts.orders} total</td>
                      <td className="px-3 py-3 text-slate-200">{shop.counts.complaints}</td>
                      <td className="px-3 py-3">
                        <div className="flex flex-wrap gap-1">
                          {shop.suspended ? <ToneTag value="suspended" label="Shop suspended" /> : null}
                          {shop.admin_orders_paused ? <ToneTag value="restricted" label="Orders paused (admin)" /> : null}
                          {!shop.suspended && !shop.admin_orders_paused && shop.is_active ? <ToneTag value="active" label="Operating" /> : null}
                          {!shop.is_active ? <ToneTag value="neutral" label="Owner closed shop" /> : null}
                          {shop.suspicious && !shop.suspended ? <ToneTag value="under_review" label="Flagged signal" /> : null}
                        </div>
                      </td>
                      <td className="px-3 py-3 text-slate-400">{when(shop.created_at)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            <div className="mt-4 flex items-center justify-between text-xs text-slate-400">
              <span>Page {page + 1} · {storesQuery.data.total} total</span>
              <div className="flex gap-2">
                <button type="button" disabled={page === 0} onClick={() => setPage((p) => Math.max(0, p - 1))} className="rounded-lg border border-white/10 px-3 py-1.5 disabled:opacity-40">Previous</button>
                <button type="button" disabled={(page + 1) * PAGE_SIZE >= storesQuery.data.total} onClick={() => setPage((p) => p + 1)} className="rounded-lg border border-white/10 px-3 py-1.5 disabled:opacity-40">Next</button>
              </div>
            </div>
          </>
        )}
      </SectionCard>
    </div>
  );
}
