"use client";

import { FormEvent, useMemo, useState } from "react";
import Link from "next/link";
import { Search, SearchX } from "lucide-react";

import { useAdminResource } from "@/hooks/use-admin-resource";
import { useDebouncedValue } from "@/hooks/use-debounced-value";
import { PageHeader } from "@/components/intelligence/visuals";
import { ResourceState } from "@/components/ui/primitives";
import { SectionCard, ToneTag } from "./ui";

const GROUP_META: Array<{ key: string; label: string; hint: string }> = [
  { key: "buyers_sellers", label: "Buyers & sellers", hint: "Account profiles with shops, listings and activity" },
  { key: "stores", label: "Stores", hint: "Shop profiles, ownership and moderation" },
  { key: "listings", label: "Listings", hint: "Listing records and moderation history" },
  { key: "orders", label: "Orders", hint: "Full order lifecycle and investigation" },
  { key: "complaints", label: "Complaints", hint: "Triage queue entries" },
  { key: "disputes", label: "Disputes", hint: "Deal dispute cases" },
  { key: "notifications", label: "Related notifications", hint: "Order notifications linked to matching records" },
];

export function InvestigateWorkspace({ initialQuery = "" }: { initialQuery?: string }) {
  const [input, setInput] = useState(initialQuery);
  const [submitted, setSubmitted] = useState(initialQuery);
  const debounced = useDebouncedValue(input, 350);
  const activeQuery = (debounced.trim().length >= 2 ? debounced.trim() : submitted.trim()).slice(0, 100);

  const params = useMemo(() => new URLSearchParams({ q: activeQuery, limit: "12" }), [activeQuery]);
  const search = useAdminResource("marketplaceInvestigate", params, activeQuery.length >= 2);

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setSubmitted(input.trim());
  }

  return (
    <div className="space-y-5">
      <PageHeader
        eyebrow="Trust & Support · Unified investigation"
        title="Marketplace investigation"
        description="One entry point across buyers, sellers, shops, listings, orders, complaints, disputes and related notifications. Open any record and follow contextual links between them."
        icon={<Search size={18} />}
      />

      <SectionCard title="Search marketplace records" subtitle="Enter at least 2 characters — a name, shop, email, phone number, product title, order reference (BK-…), complaint word or deal id.">
        <form onSubmit={submit} className="flex flex-wrap items-center gap-3">
          <div className="relative min-w-[220px] flex-1 basis-[300px]">
            <Search size={15} className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-500" />
            <input
              value={input}
              onChange={(event) => setInput(event.target.value)}
              placeholder="Search buyers, sellers, shops, listings, order refs…"
              aria-label="Unified investigation search"
              className="h-11 w-full rounded-lg border border-white/[0.09] bg-black/20 pl-9 pr-3 text-sm text-slate-100 placeholder:text-slate-600"
            />
          </div>
          <button type="submit" className="h-11 rounded-lg bg-[#8b75ff] px-5 text-xs font-semibold text-white">Investigate</button>
        </form>
      </SectionCard>

      {activeQuery.length < 2 ? (
        <div className="nx-panel p-6 text-center text-xs text-slate-400">
          <SearchX size={22} className="mx-auto mb-2 text-slate-500" />
          Start typing above to search across every marketplace record type.
        </div>
      ) : search.isLoading ? (
        <div className="nx-panel p-5"><ResourceState state="loading" message="Searching marketplace records…" /></div>
      ) : search.isError ? (
        <div className="nx-panel p-5"><ResourceState state="error" message={search.error instanceof Error ? search.error.message : "Search failed."} /></div>
      ) : search.data ? (
        <div className="space-y-4">
          <p className="text-xs text-slate-400">{search.data.total} matching record(s) for “{search.data.query}”</p>
          <div className="grid gap-4 lg:grid-cols-2">
            {GROUP_META.map((group) => {
              const items = (search.data.groups as unknown as Record<string, Array<{ id: string; label: string; href?: string; subtitle?: string | null; meta?: string | null }>>)[group.key] ?? [];
              return (
                <SectionCard key={group.key} title={`${group.label} (${items.length})`} subtitle={group.hint}>
                  {items.length === 0 ? (
                    <p className="text-xs text-slate-600">No matches.</p>
                  ) : (
                    <ul className="space-y-2 text-xs">
                      {items.map((item) => {
                        const row = item as { order_id?: string };
                        const href = group.key === "orders"
                          ? `/orders/${item.id}`
                          : group.key === "notifications"
                            ? (row.order_id ? `/orders/${row.order_id}` : (item.href ?? "/notifications"))
                            : (item.href ?? (group.key === "complaints" ? "/complaints" : "#"));
                        return (
                          <li key={item.id} className="flex items-start justify-between gap-3 rounded-lg border border-white/[0.06] bg-black/20 p-3">
                            <div className="min-w-0">
                              <Link href={href} className="font-semibold text-slate-100 hover:text-[#c9beff]">{item.label}</Link>
                              {item.subtitle ? <p className="mt-0.5 line-clamp-2 text-[11px] text-slate-400">{item.subtitle}</p> : null}
                            </div>
                            {item.meta ? <ToneTag value={item.meta} /> : null}
                          </li>
                        );
                      })}
                    </ul>
                  )}
                </SectionCard>
              );
            })}
          </div>
        </div>
      ) : null}
    </div>
  );
}
