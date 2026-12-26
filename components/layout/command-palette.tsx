"use client";

import { useQuery } from "@tanstack/react-query";
import {
  BadgeDollarSign,
  ClipboardList,
  CornerDownLeft,
  FileSearch,
  FileText,
  Gauge,
  Landmark,
  LayoutDashboard,
  ListChecks,
  Loader2,
  MessageSquareWarning,
  Package,
  Receipt,
  Search,
  Settings,
  ShieldAlert,
  Store,
  Users,
  X,
  type LucideIcon,
} from "lucide-react";
import { useRouter } from "next/navigation";
import { useEffect, useMemo, useRef, useState, type KeyboardEvent as ReactKeyboardEvent } from "react";

import { useDebouncedValue } from "@/hooks/use-debounced-value";
import { AdminSearchResponseSchema, type AdminSearchResponse } from "@/lib/api/governance-schemas";
import { flatPrimaryEntries, filterPrimaryNavGroups } from "@/lib/navigation/primary";
import { cn } from "@/lib/utils";

type PaletteItem = { key: string; label: string; hint: string; href: string; icon: LucideIcon; group: string; badge?: string };

const ICONS: Record<string, LucideIcon> = {
  layout: LayoutDashboard, store: Store, listChecks: ListChecks, clipboardList: ClipboardList,
  users: Users, shield: ShieldAlert, shieldAlert: ShieldAlert, landmark: Landmark, radar: Package,
  settings: Settings, megaphone: MessageSquareWarning, bell: MessageSquareWarning, mail: FileText,
  gauge: Gauge, activity: Package, fileText: FileText, fileSearch: FileSearch, microscope: Search,
  sparkles: BadgeDollarSign, trendingUp: Landmark, barChart3: Landmark, receipt: Receipt,
  messageWarning: MessageSquareWarning, messageSquare: MessageSquareWarning, radio: BadgeDollarSign,
};

const SEARCH_GROUPS = [
  { key: "users", paramHref: (q: string) => `/users?search=${encodeURIComponent(q)}`, label: "Users", permission: "can_manage_users", icon: Users },
  { key: "stores", paramHref: (q: string) => `/stores?search=${encodeURIComponent(q)}`, label: "Shops", permission: "can_view_admin_stores", altPermission: "can_manage_admin_stores", icon: Store },
  { key: "listings", paramHref: (q: string) => `/listings?search=${encodeURIComponent(q)}`, label: "Listings", permission: "can_view_admin_listings", altPermission: "can_moderate_admin_listings", icon: ListChecks },
  { key: "orders", paramHref: (q: string) => `/orders?search=${encodeURIComponent(q)}`, label: "Orders", permission: "can_view_store_orders_admin", altPermission: "can_investigate_store_orders_admin", icon: ClipboardList },
  { key: "complaints", paramHref: (q: string) => `/complaints?search=${encodeURIComponent(q)}&queue=all`, label: "Complaints", permission: "can_view_feedback", altPermission: "can_manage_feedback", icon: MessageSquareWarning },
  { key: "payments", paramHref: (q: string) => `/payments?search=${encodeURIComponent(q)}`, label: "Payments", permission: "can_view_transactions", icon: Landmark },
  { key: "audit", paramHref: (q: string) => `/audit-logs?resource_id=${encodeURIComponent(q)}`, label: "Audit trail by record ID", permission: "can_view_admin_audit_logs", icon: FileSearch },
] as const;

type RecentRoute = { href: string; label: string };
const recentRoutes: RecentRoute[] = [];
export function rememberRecentRoute(route: RecentRoute) {
  const existing = recentRoutes.findIndex((entry) => entry.href === route.href);
  if (existing >= 0) recentRoutes.splice(existing, 1);
  recentRoutes.unshift(route);
  if (recentRoutes.length > 5) recentRoutes.length = 5;
}

async function fetchGlobalSearch(query: string, signal: AbortSignal): Promise<AdminSearchResponse> {
  const response = await fetch(`/api/broka/admin/search?q=${encodeURIComponent(query)}&per_group=4`, {
    credentials: "same-origin",
    cache: "no-store",
    headers: { Accept: "application/json" },
    signal,
  });
  if (!response.ok) {
    throw new Error(response.status === 403 ? "Search permission check refused this query." : "Record search is temporarily unavailable.");
  }
  const json = await response.json();
  return AdminSearchResponseSchema.parse(json);
}

export function CommandPalette({
  onClose,
  permissions,
  initialQuery = "",
}: {
  onClose: () => void;
  permissions: readonly string[] | null;
  initialQuery?: string;
}) {
  const router = useRouter();
  const [query, setQuery] = useState(initialQuery);
  const debouncedQuery = useDebouncedValue(query, 250);
  const [index, setIndex] = useState(0);
  const inputRef = useRef<HTMLInputElement | null>(null);
  const dialogRef = useRef<HTMLDivElement | null>(null);
  const closeRef = useRef<HTMLButtonElement | null>(null);

  useEffect(() => {
    const previous = document.activeElement instanceof HTMLElement ? document.activeElement : null;
    inputRef.current?.focus();
    return () => previous?.focus();
  }, []);

  const trimmedQuery = debouncedQuery.trim();
  const searchQuery = useQuery({
    queryKey: ["admin-global-search", trimmedQuery],
    queryFn: ({ signal }) => fetchGlobalSearch(trimmedQuery, signal),
    enabled: trimmedQuery.length >= 2,
    staleTime: 15_000,
    retry: false,
  });

  const permittedGroups = useMemo(() => filterPrimaryNavGroups(permissions), [permissions]);
  const permittedFlat = useMemo(
    () => permittedGroups.flatMap((group) => group.items.map((item) => ({ ...item, group: group.label }))),
    [permittedGroups],
  );
  const allFlat = useMemo(() => flatPrimaryEntries(), []);

  const items = useMemo<PaletteItem[]>(() => {
    const q = query.trim();
    const needle = q.toLowerCase();
    const pages = permittedFlat
      .filter((entry) => !needle || entry.label.toLowerCase().includes(needle) || entry.group.toLowerCase().includes(needle))
      .slice(0, 14)
      .map((entry) => ({
        key: `page-${entry.href}`,
        label: entry.label,
        hint: entry.group,
        href: entry.href,
        icon: ICONS[entry.icon] ?? LayoutDashboard,
        group: "Pages & workspaces",
      }));

    if (!q) {
      const recents: PaletteItem[] = recentRoutes.map((route) => {
        const match = allFlat.find((entry) => entry.href === route.href);
        return { key: `recent-${route.href}`, label: route.label, hint: route.href, href: route.href, icon: match ? ICONS[match.icon] ?? LayoutDashboard : LayoutDashboard, group: "Jump back in" };
      });
      return [
        ...recents,
        { key: "quick-fraud", label: "Open fraud queue", hint: "Trust & Support", href: "/fraud?state=open", icon: ShieldAlert, group: "Quick jumps" },
        { key: "quick-ask", label: "Ask the contextual assistant", hint: "Assistant workspace", href: "/assistant", icon: FileSearch, group: "Quick jumps" },
        ...pages,
      ];
    }

    const list: PaletteItem[] = [...pages];
    for (const s of SEARCH_GROUPS) {
      const allowed = permissions === null || permissions.includes(s.permission) || ("altPermission" in s && s.altPermission ? permissions.includes(s.altPermission) : false);
      if (!allowed) continue;
      list.push({
        key: `search-${s.key}`,
        label: `Search ${s.label} for “${q.slice(0, 60)}”`,
        hint: "Open full filtered results",
        href: s.paramHref(q),
        icon: s.icon,
        group: "Search full directories",
      });
    }

    const data = trimmedQuery.length >= 2 ? searchQuery.data : undefined;
    if (data) {
      for (const group of data.groups) {
        for (const item of group.items) {
          list.push({
            key: `record-${group.key}-${item.id}`,
            label: item.title,
            hint: item.subtitle,
            href: item.href,
            icon: group.key === "users" ? Users : group.key === "stores" ? Store : group.key === "payments" ? Landmark : group.key === "escrow_providers" ? Landmark : FileSearch,
            group: group.label,
            badge: item.badge,
          });
        }
      }
    }
    return list;
  }, [query, permittedFlat, allFlat, permissions, trimmedQuery, searchQuery.data]);

  const groups = useMemo(() => {
    const buckets = new Map<string, PaletteItem[]>();
    for (const item of items) {
      const bucket = buckets.get(item.group);
      if (bucket) bucket.push(item); else buckets.set(item.group, [item]);
    }
    return Array.from(buckets.entries());
  }, [items]);
  const positionOf = useMemo(() => new Map(items.map((item, position) => [item.key, position])), [items]);
  useEffect(() => { setIndex(0); }, [query, searchQuery.data]);

  function go(item: PaletteItem | undefined) {
    if (!item) return;
    onClose();
    router.push(item.href);
  }

  function onKeyDown(event: ReactKeyboardEvent<HTMLDivElement>) {
    if (event.key === "Escape") { event.preventDefault(); onClose(); }
    else if (event.key === "ArrowDown") { event.preventDefault(); setIndex((current) => (items.length ? (current + 1) % items.length : 0)); }
    else if (event.key === "ArrowUp") { event.preventDefault(); setIndex((current) => (items.length ? (current - 1 + items.length) % items.length : 0)); }
    else if (event.key === "Enter" && document.activeElement !== closeRef.current) { event.preventDefault(); go(items[index]); }
    else if (event.key === "Tab") {
      // Combobox dialog: cycle focus strictly between the search input and Close button.
      const active = document.activeElement;
      if (event.shiftKey) {
        if (active === inputRef.current) { event.preventDefault(); closeRef.current?.focus(); }
        else if (active === closeRef.current) { event.preventDefault(); inputRef.current?.focus(); }
      } else if (active === inputRef.current) {
        event.preventDefault(); closeRef.current?.focus();
      } else {
        event.preventDefault(); inputRef.current?.focus();
      }
    }
  }

  const activeRecordCount = (searchQuery.data?.groups ?? []).reduce((sum, g) => sum + g.items.length, 0);
  const showSearching = query.trim().length >= 2 && (searchQuery.isFetching || trimmedQuery !== query.trim());
  const showEmpty = query.trim().length >= 2 && !showSearching && !searchQuery.isError && Boolean(searchQuery.data) && activeRecordCount === 0;

  return (
    <div className="fixed inset-0 z-[70] flex items-start justify-center bg-black/75 px-3 pt-[6vh] backdrop-blur-sm sm:px-4 sm:pt-[10vh]" onKeyDown={onKeyDown}>
      <button type="button" className="absolute inset-0 cursor-default" aria-label="Close command palette backdrop" tabIndex={-1} onClick={onClose} />
      <div ref={dialogRef} role="dialog" aria-modal="true" aria-label="Command palette" className="palette-panel nx-panel relative flex max-h-[86dvh] w-full max-w-2xl flex-col overflow-hidden !rounded-2xl">
        <div className="flex items-center gap-2 border-b border-white/[0.07] px-3 py-2.5 sm:gap-3 sm:px-4 sm:py-3">
          <Search size={16} className="shrink-0 text-[#c9beff]" aria-hidden="true" />
          <input
            ref={inputRef}
            value={query}
            onChange={(event) => setQuery(event.target.value)}
            placeholder="Search users, shops, listings, orders, complaints, payments…"
            aria-label="Command"
            aria-controls="palette-results"
            aria-activedescendant={items[index] ? `palette-${items[index].key}` : undefined}
            role="combobox"
            aria-expanded="true"
            aria-autocomplete="list"
            maxLength={100}
            className="h-9 min-w-0 flex-1 bg-transparent text-sm text-slate-100 outline-none placeholder:text-slate-500"
          />
          {showSearching ? <Loader2 size={15} className="shrink-0 animate-spin text-[#a895ff]" aria-label="Searching records" /> : null}
          <button ref={closeRef} type="button" onClick={onClose} aria-label="Close command palette" className="focus-ring rounded-lg border border-white/10 p-1.5 text-slate-300 hover:bg-white/10">
            <X size={14} />
          </button>
        </div>

        <div className="sr-only" aria-live="polite">
          {query.trim().length >= 2 ? (showSearching ? "Searching records" : `${activeRecordCount} matching records found`) : ""}
        </div>

        {query.trim().length >= 2 && searchQuery.isError ? (
          <p className="border-b border-amber-400/20 bg-amber-400/10 px-4 py-2 text-xs text-amber-100" role="status">
            Record search is unavailable right now ({searchQuery.error instanceof Error ? searchQuery.error.message : "network error"}). Page and directory search below still works.
          </p>
        ) : null}

        <ul id="palette-results" role="listbox" aria-label="Results" className="scroll-thin min-h-0 flex-1 overflow-y-auto p-2">
          {groups.map(([group, entries]) => (
            <li key={group} role="presentation">
              <p className="px-3 pb-1 pt-2 text-[9px] font-bold uppercase tracking-[0.2em] text-slate-500">{group}</p>
              <ul role="group" aria-label={group}>
                {entries.map((item) => {
                  const Icon = item.icon;
                  const position = positionOf.get(item.key) ?? -1;
                  const active = position === index;
                  return (
                    <li key={item.key} id={`palette-${item.key}`} role="option" aria-selected={active}>
                      <button
                        type="button"
                        tabIndex={-1}
                        onMouseEnter={() => setIndex(position)}
                        onClick={() => go(item)}
                        className={cn("flex w-full items-center gap-3 rounded-xl px-3 py-2.5 text-left text-sm transition", active ? "bg-[#947bff]/15 text-white" : "text-slate-300")}
                      >
                        <span className={cn("grid h-8 w-8 shrink-0 place-items-center rounded-lg border", active ? "border-[#947bff]/45 bg-[#947bff]/15 text-[#ded8ff]" : "border-white/[0.07] bg-white/[0.03] text-slate-400")} aria-hidden="true"><Icon size={15} /></span>
                        <span className="min-w-0 flex-1">
                          <span className="block truncate font-medium">{item.label}</span>
                          <span className="block truncate text-[11px] text-slate-400">{item.hint}</span>
                        </span>
                        {item.badge ? (
                          <span className="shrink-0 rounded-md border border-white/10 bg-white/[0.04] px-1.5 py-0.5 text-[9px] font-semibold uppercase tracking-wide text-slate-300">{item.badge.replaceAll("_", " ")}</span>
                        ) : null}
                        {active ? <CornerDownLeft size={14} className="shrink-0 text-slate-400" aria-hidden="true" /> : null}
                      </button>
                    </li>
                  );
                })}
              </ul>
            </li>
          ))}
          {!items.length ? <li className="px-3 py-6 text-center text-xs text-slate-400">No pages or records match “{query}” with your permissions.</li> : null}
          {showEmpty && items.length > 0 ? (
            <li className="px-3 py-3 text-center text-[11px] text-slate-400">No record matches for “{query.trim()}”. Try a reference, name or ID above.</li>
          ) : null}
        </ul>

        <div className="flex flex-wrap items-center gap-x-4 gap-y-1 border-t border-white/[0.06] px-4 py-2 text-[10px] text-slate-500">
          <span className="inline-flex items-center gap-1"><kbd className="rounded border border-white/10 px-1">↑</kbd><kbd className="rounded border border-white/10 px-1">↓</kbd> navigate</span>
          <span className="inline-flex items-center gap-1"><kbd className="rounded border border-white/10 px-1">↵</kbd> open</span>
          <span className="inline-flex items-center gap-1"><kbd className="rounded border border-white/10 px-1">Esc</kbd> close</span>
          {searchQuery.data?.restricted_groups.length ? (
            <span className="text-slate-400">Hidden by your permissions: {searchQuery.data.restricted_groups.join(", ")}</span>
          ) : null}
          <span className="ml-auto hidden sm:inline">Server-side bounded search · nothing stored in the browser</span>
        </div>
      </div>
    </div>
  );
}
