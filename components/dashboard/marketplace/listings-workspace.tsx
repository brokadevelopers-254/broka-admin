"use client";

import { FormEvent, useMemo, useState } from "react";
import Link from "next/link";
import { ListChecks, Search, Sparkles } from "lucide-react";
import { useQueryClient } from "@tanstack/react-query";

import { useAdminResource } from "@/hooks/use-admin-resource";
import { PageHeader } from "@/components/intelligence/visuals";
import { ResourceState } from "@/components/ui/primitives";
import { marketplaceRequest } from "@/lib/api/marketplace-client";
import { ActionDialog } from "./action-dialog";
import { useGovernedRunner } from "./governed";
import { SectionCard, ToneTag, btnClass, fmtKes, when } from "./ui";

const PAGE_SIZE = 25;
type Tab = "listings" | "featured" | "offenders";

type InitialFilters = {
  initialTab?: string;
  initialSellerId?: string;
  initialStoreId?: string;
  initialSearch?: string;
  initialSort?: string;
  initialDateFrom?: string;
  initialDateTo?: string;
};

const LISTING_SORTS = new Set(["newest", "popular", "name"]);
function dayStartIso(day: string): string | null {
  return /^\d{4}-\d{2}-\d{2}$/.test(day) ? `${day}T00:00:00Z` : null;
}
function dayEndIso(day: string): string | null {
  return /^\d{4}-\d{2}-\d{2}$/.test(day) ? `${day}T23:59:59Z` : null;
}

export function ListingsWorkspace({
  initialTab = "listings",
  initialSellerId = "",
  initialStoreId = "",
  initialSearch = "",
  initialSort = "newest",
  initialDateFrom = "",
  initialDateTo = "",
}: InitialFilters) {
  const [tab, setTab] = useState<Tab>(["listings", "featured", "offenders"].includes(initialTab) ? (initialTab as Tab) : "listings");
  const [searchInput, setSearchInput] = useState(initialSearch);
  const [search, setSearch] = useState(initialSearch);
  const [sort, setSort] = useState(LISTING_SORTS.has(initialSort) ? initialSort : "newest");
  const [dateFrom, setDateFrom] = useState(initialDateFrom);
  const [dateTo, setDateTo] = useState(initialDateTo);
  const [status, setStatus] = useState("all");
  const [moderation, setModeration] = useState("all");
  const [page, setPage] = useState(0);
  const [sellerId, setSellerId] = useState(initialSellerId);
  const [storeId, setStoreId] = useState(initialStoreId);

  const [featuredState, setFeaturedState] = useState("all");
  const [featureDialog, setFeatureDialog] = useState<null | { listingId?: string }>(null);
  const [removingId, setRemovingId] = useState<string | null>(null);

  const queryClient = useQueryClient();
  const { run, notify, reauthElement, noticeElement } = useGovernedRunner();
  const statusQuery = useAdminResource("adminAuthStatus");
  const permissions = statusQuery.data?.permissions ?? [];
  const canModerate = permissions.includes("can_moderate_admin_listings");
  const canFeature = permissions.includes("can_manage_featured_listings");

  const listingQuery = useMemo(() => {
    const q = new URLSearchParams({ limit: String(PAGE_SIZE), offset: String(page * PAGE_SIZE) });
    if (search) q.set("search", search);
    if (status !== "all") q.set("status", status);
    if (moderation !== "all") q.set("moderation", moderation);
    if (sellerId) q.set("seller_id", sellerId);
    if (storeId) q.set("store_id", storeId);
    if (sort !== "newest") q.set("sort", sort);
    const fromIso = dayStartIso(dateFrom);
    const toIso = dayEndIso(dateTo);
    if (fromIso && (!toIso || dateFrom <= dateTo)) q.set("date_from", fromIso);
    if (toIso && (!fromIso || dateFrom <= dateTo)) q.set("date_to", toIso);
    return q;
  }, [search, status, moderation, sort, dateFrom, dateTo, page, sellerId, storeId]);

  const featuredQuery = useMemo(() => {
    const q = new URLSearchParams({ limit: "50", offset: "0" });
    if (featuredState !== "all") q.set("state", featuredState);
    return q;
  }, [featuredState]);

  const listings = useAdminResource("marketplaceListings", listingQuery, tab === "listings");
  const featured = useAdminResource("marketplaceFeatured", featuredQuery, tab === "featured");
  const offenders = useAdminResource("marketplaceRepeatOffenders", new URLSearchParams({ window_days: "90", min_actions: "2" }), tab === "offenders");

  function submitSearch(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setPage(0);
    setSearch(searchInput.trim());
  }

  return (
    <div className="space-y-5">
      <PageHeader
        eyebrow="Marketplace & Commerce · Listings"
        title="Listing administration"
        description="Visibility controls and temporary restrictions sit apart from a seller's lifecycle status. Editorial featured placements never alter views or organic popularity metrics."
        icon={<ListChecks size={18} />}
        actions={<Link href="/investigate" className={btnClass()}>Unified investigation</Link>}
      />

      {noticeElement}
      {reauthElement}
      {sellerId || storeId ? (
        <div className="flex flex-wrap items-center gap-2 text-xs text-slate-300">
          {sellerId ? <button type="button" onClick={() => { setSellerId(""); setPage(0); }} className="rounded-lg border border-[#8b75ff]/40 bg-[#8b75ff]/10 px-3 py-1.5">Seller filter ×</button> : null}
          {storeId ? <button type="button" onClick={() => { setStoreId(""); setPage(0); }} className="rounded-lg border border-[#8b75ff]/40 bg-[#8b75ff]/10 px-3 py-1.5">Shop filter ×</button> : null}
        </div>
      ) : null}

      <div className="flex flex-wrap gap-2">
        {([["listings", "All listings"], ["featured", "Featured placements"], ["offenders", "Repeat-offender signals"]] as Array<[Tab, string]>).map(([id, label]) => (
          <button
            key={id}
            type="button"
            onClick={() => setTab(id)}
            className={`rounded-lg px-4 py-2 text-xs font-semibold transition ${tab === id ? "bg-[#8b75ff] text-white" : "border border-white/10 bg-white/[0.03] text-slate-300 hover:text-white"}`}
          >
            {label}
          </button>
        ))}
      </div>

      {tab === "listings" ? (
        <>
          <SectionCard title="Listings directory" subtitle="Search by listing name or description; filter by lifecycle status and moderation visibility.">
            <form onSubmit={submitSearch} className="flex flex-wrap items-center gap-3">
              <div className="relative min-w-[200px] flex-1 basis-[260px]">
                <Search size={14} className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-500" />
                <input value={searchInput} onChange={(e) => setSearchInput(e.target.value)} placeholder="Product name or description…" aria-label="Search listings" className="h-10 w-full rounded-lg border border-white/[0.09] bg-black/20 pl-9 pr-3 text-xs text-slate-100 placeholder:text-slate-600" />
              </div>
              <select value={status} onChange={(e) => { setStatus(e.target.value); setPage(0); }} aria-label="Listing lifecycle status" className="h-10 rounded-lg border border-white/[0.09] bg-black/20 px-3 text-xs text-slate-200">
                <option value="all">All lifecycle statuses</option>
                <option value="active">active</option>
                <option value="pending">pending</option>
                <option value="completed">completed</option>
                <option value="cancelled">cancelled</option>
              </select>
              <select value={moderation} onChange={(e) => { setModeration(e.target.value); setPage(0); }} aria-label="Listing moderation filter" className="h-10 rounded-lg border border-white/[0.09] bg-black/20 px-3 text-xs text-slate-200">
                <option value="all">All visibility states</option>
                <option value="visible">Visible</option>
                <option value="hidden">Hidden by admin</option>
                <option value="restricted">Temporarily restricted</option>
              </select>
              <select value={sort} onChange={(e) => { setSort(e.target.value); setPage(0); }} aria-label="Sort listings" className="h-10 rounded-lg border border-white/[0.09] bg-black/20 px-3 text-xs text-slate-200">
                <option value="newest">Newest first</option>
                <option value="popular">Most viewed (popular)</option>
                <option value="name">Name A–Z</option>
              </select>
              <label className="flex items-center gap-1.5 text-[11px] text-slate-400">From<input type="date" value={dateFrom} max={dateTo || undefined} onChange={(e) => { setDateFrom(e.target.value); setPage(0); }} aria-label="Listings date from" className="h-10 rounded-lg border border-white/[0.09] bg-black/20 px-2.5 text-xs text-slate-200" /></label>
              <label className="flex items-center gap-1.5 text-[11px] text-slate-400">To<input type="date" value={dateTo} min={dateFrom || undefined} onChange={(e) => { setDateTo(e.target.value); setPage(0); }} aria-label="Listings date to" className="h-10 rounded-lg border border-white/[0.09] bg-black/20 px-2.5 text-xs text-slate-200" /></label>
              <button type="submit" className="h-10 rounded-lg bg-[#8b75ff] px-4 text-xs font-semibold text-white">Search</button>
            </form>
            {dateFrom && dateTo && dateFrom > dateTo ? <p className="mt-2 text-xs text-amber-300" role="status">The From date is after the To date. Adjust the dates to apply a range filter.</p> : null}
          </SectionCard>

          <SectionCard title={listings.data ? `${listings.data.total} listings` : "Listings"} actions={<div className="flex flex-wrap items-center gap-2">{canModerate ? <span className="text-[11px] text-emerald-300">Moderation actions available inside a listing</span> : null}{canFeature ? <button type="button" onClick={() => setFeatureDialog({})} className={btnClass(true)}><span className="inline-flex items-center gap-1.5"><Sparkles size={13} /> Feature a listing</span></button> : null}</div>}>
            {listings.isLoading ? (
              <ResourceState state="loading" message="Loading listings…" />
            ) : listings.isError ? (
              <ResourceState state="error" message={listings.error instanceof Error ? listings.error.message : "Unable to load listings."} action={<button type="button" onClick={() => void listings.refetch()} className={btnClass()}>Retry</button>} />
            ) : !listings.data || listings.data.items.length === 0 ? (
              <ResourceState state="empty" message="No listings match these filters." />
            ) : (
              <>
                <div className="overflow-x-auto">
                  <table className="w-full min-w-[1000px] text-left text-xs">
                    <thead>
                      <tr className="border-b border-white/[0.08] text-[10px] uppercase tracking-[0.12em] text-slate-500">
                        <th className="px-3 py-2">Listing</th>
                        <th className="px-3 py-2">Seller / Shop</th>
                        <th className="px-3 py-2">Price</th>
                        <th className="px-3 py-2">Lifecycle</th>
                        <th className="px-3 py-2">Moderation</th>
                        <th className="px-3 py-2">Organic views</th>
                        <th className="px-3 py-2">Featured</th>
                      </tr>
                    </thead>
                    <tbody>
                      {listings.data.items.map((item) => (
                        <tr key={item.id} className="border-b border-white/[0.04] hover:bg-white/[0.02]">
                          <td className="px-3 py-3">
                            <Link href={`/listings/${item.id}`} className="font-semibold text-slate-100 hover:text-[#c9beff]">{item.name}</Link>
                            <p className="mt-0.5 text-[11px] text-slate-500">{item.category} · {item.location_name ?? "Kenya"}</p>
                          </td>
                          <td className="px-3 py-3">
                            <Link href={`/users/${item.seller.id}`} className="text-[#a895ff] hover:text-white">{item.seller.name ?? item.seller.id}</Link>
                            {item.store ? <p className="mt-0.5 text-[11px] text-slate-400"><Link href={`/stores/${item.store.id}`} className="hover:text-white">{item.store.name ?? item.store.id}</Link></p> : null}
                          </td>
                          <td className="px-3 py-3 text-slate-200">{fmtKes(item.price)}{item.price_unit ? ` / ${item.price_unit}` : ""}</td>
                          <td className="px-3 py-3"><ToneTag value={item.status ?? "unknown"} /></td>
                          <td className="px-3 py-3">
                            <ToneTag value={item.moderation_state} />
                            {item.moderation_state !== "visible" ? <p className="mt-1 max-w-[200px] text-[11px] text-slate-400">{item.moderation_reason}</p> : null}
                            {item.complaints_count ? <p className="mt-1 text-[11px] text-amber-300">{item.complaints_count} complaint(s)</p> : null}
                          </td>
                          <td className="px-3 py-3 text-slate-300">{item.views ?? 0}</td>
                          <td className="px-3 py-3">{item.is_featured ? <ToneTag value="active" label="Featured" /> : <span className="text-slate-500">—</span>}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
                <div className="mt-4 flex items-center justify-between text-xs text-slate-400">
                  <span>Page {page + 1} · {listings.data.total} total</span>
                  <div className="flex gap-2">
                    <button type="button" disabled={page === 0} onClick={() => setPage((p) => Math.max(0, p - 1))} className="rounded-lg border border-white/10 px-3 py-1.5 disabled:opacity-40">Previous</button>
                    <button type="button" disabled={(page + 1) * PAGE_SIZE >= listings.data.total} onClick={() => setPage((p) => p + 1)} className="rounded-lg border border-white/10 px-3 py-1.5 disabled:opacity-40">Next</button>
                  </div>
                </div>
              </>
            )}
          </SectionCard>
        </>
      ) : null}

      {tab === "featured" ? (
        <SectionCard
          title="Editorial featured placements"
          subtitle={featured.data?.policy ?? "Editorial placements set is_featured and featured_until only. Organic ranking inputs are never modified."}
          actions={
            <div className="flex flex-wrap items-center gap-2">
              <select value={featuredState} onChange={(e) => setFeaturedState(e.target.value)} aria-label="Featured placement state" className="h-9 rounded-lg border border-white/[0.09] bg-black/20 px-3 text-xs text-slate-200">
                <option value="all">All states</option>
                <option value="active">Active</option>
                <option value="scheduled">Scheduled</option>
                <option value="expired">Expired</option>
                <option value="removed">Removed</option>
              </select>
              {canFeature ? <button type="button" onClick={() => setFeatureDialog({})} className={btnClass(true)}>New placement</button> : null}
            </div>
          }
        >
          {featured.isLoading ? (
            <ResourceState state="loading" message="Loading featured placements…" />
          ) : featured.isError ? (
            <ResourceState state="error" message={featured.error instanceof Error ? featured.error.message : "Unable to load featured placements."} />
          ) : !featured.data || featured.data.items.length === 0 ? (
            <ResourceState state="empty" message="No featured placements in this state." />
          ) : (
            <ul className="space-y-3 text-xs">
              {featured.data.items.map((p) => (
                <li key={p.id} className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-white/[0.06] bg-black/20 p-3">
                  <div className="min-w-[240px] flex-1">
                    <Link href={`/listings/${p.listing_id}`} className="font-semibold text-slate-100 hover:text-[#c9beff]">{p.listing?.name ?? p.listing_id}</Link>
                    <p className="mt-0.5 text-[11px] text-slate-500">From {when(p.starts_at)} to {when(p.expires_at)} · {p.status}</p>
                    <p className="mt-1 text-slate-300">{p.reason}</p>
                    {p.removal_reason ? <p className="mt-1 text-rose-300">Removed: {p.removal_reason}</p> : null}
                  </div>
                  <div className="flex items-center gap-2">
                    <ToneTag value={p.effective_status ?? p.status} />
                    {canFeature && (p.status === "active" || p.status === "scheduled") ? (
                      <button type="button" onClick={() => setRemovingId(p.id)} className="rounded-lg border border-rose-400/30 px-3 py-1.5 text-xs text-rose-200 hover:bg-rose-400/10">Remove</button>
                    ) : null}
                  </div>
                </li>
              ))}
            </ul>
          )}
        </SectionCard>
      ) : null}

      {tab === "offenders" ? (
        <SectionCard title="Repeat-offender signals" subtitle="Sellers with repeated listing hides or restrictions in the last 90 days (at least 2 interventions). Review evidence before acting on the account.">
          {offenders.isLoading ? (
            <ResourceState state="loading" message="Loading repeat-offender signals…" />
          ) : offenders.isError ? (
            <ResourceState state="error" message={offenders.error instanceof Error ? offenders.error.message : "Unable to load signals."} />
          ) : !offenders.data || offenders.data.items.length === 0 ? (
            <ResourceState state="empty" message="No sellers crossed the repeat-offender threshold in this window." />
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead>
                  <tr className="border-b border-white/[0.08] text-[10px] uppercase tracking-[0.12em] text-slate-500">
                    <th className="px-3 py-2">Seller</th>
                    <th className="px-3 py-2">Moderation actions</th>
                    <th className="px-3 py-2">Listings affected</th>
                    <th className="px-3 py-2">Complaints</th>
                    <th className="px-3 py-2">Last intervention</th>
                  </tr>
                </thead>
                <tbody>
                  {offenders.data.items.map((row) => (
                    <tr key={row.seller.id} className="border-b border-white/[0.04]">
                      <td className="px-3 py-3"><Link href={`/users/${row.seller.id}`} className="text-[#a895ff] hover:text-white">{row.seller.name ?? row.seller.id}</Link></td>
                      <td className="px-3 py-3 text-slate-200">{row.moderation_actions}</td>
                      <td className="px-3 py-3 text-slate-200">{row.listings_affected}</td>
                      <td className="px-3 py-3 text-slate-200">{row.complaints_against_user}</td>
                      <td className="px-3 py-3 text-slate-400">{when(row.last_action_at)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </SectionCard>
      ) : null}

      {featureDialog ? (
        <ActionDialog
          title="Create editorial featured placement"
          subtitle="Only active, visible listings are eligible. Views and popularity metrics are never changed."
          fields={[
            { name: "listing_id", label: "Listing ID", type: "text", required: true, defaultValue: featureDialog.listingId ?? "", placeholder: "Listing id (copy from listing detail)" },
            { name: "starts_at", label: "Promotion start (optional — defaults to now)", type: "datetime-local" },
            { name: "expires_at", label: "Promotion expiry *", type: "datetime-local", required: true },
            { name: "reason", label: "Editorial promotion reason", type: "textarea", required: true },
          ]}
          submitLabel="Create placement"
          onClose={() => setFeatureDialog(null)}
          onSubmit={async (values) => {
            await run(
              () => marketplaceRequest("admin/marketplace/featured", {
                listing_id: values.listing_id.trim(),
                starts_at: values.starts_at ? new Date(values.starts_at).toISOString() : null,
                expires_at: new Date(values.expires_at).toISOString(),
                reason: values.reason.trim(),
              }, { idempotencyKey: crypto.randomUUID() }),
              "Create featured placement",
            );
            notify("Featured placement saved.", "success");
            void queryClient.invalidateQueries({ queryKey: ["broka-admin", "marketplaceFeatured"] });
          }}
        />
      ) : null}

      {removingId ? (
        <ActionDialog
          title="Remove featured placement"
          subtitle="Removes the editorial pin immediately and records the removal reason. Listing views and metrics are untouched."
          fields={[{ name: "reason", label: "Removal reason", type: "textarea", required: true }]}
          submitLabel="Remove placement"
          onClose={() => setRemovingId(null)}
          onSubmit={async (values) => {
            await run(
              () => marketplaceRequest(`admin/marketplace/featured/${encodeURIComponent(removingId)}/remove`, { reason: values.reason.trim() }, { idempotencyKey: crypto.randomUUID() }),
              "Remove featured placement",
            );
            notify("Featured placement removed.", "success");
            void queryClient.invalidateQueries({ queryKey: ["broka-admin", "marketplaceFeatured"] });
          }}
        />
      ) : null}
    </div>
  );
}
