"use client";

import {
  Activity,
  BadgeDollarSign,
  BarChart3,
  Bell,
  Brain,
  Bot,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  ClipboardList,
  Cpu,
  FileSearch,
  FileText,
  Gauge,
  Handshake,
  History,
  Home,
  KeyRound,
  Landmark,
  LayoutDashboard,
  ListChecks,
  LogOut,
  Mail,
  Megaphone,
  Menu,
  MessageSquare,
  MessageSquareWarning,
  Microscope,
  MoreHorizontal,
  Network,
  Package,
  PanelRight,
  Radar,
  Receipt,
  Search,
  Settings,
  Shield,
  ShieldAlert,
  SlidersHorizontal,
  Sparkles,
  Store,
  TrendingUp,
  UserX,
  Users,
  Workflow,
  X,
  type LucideIcon,
} from "lucide-react";
import Link from "next/link";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { Suspense, useEffect, useMemo, useRef, useState } from "react";

import { cn, formatRouteLabel } from "@/lib/utils";
import { useUnreadAlerts } from "@/hooks/use-alerts";
import { useAlertsStream } from "@/hooks/use-alerts-stream";
import { useAdminResource } from "@/hooks/use-admin-resource";
import type { AdminIdentity } from "@/types/broka";
import type { UiPreferences } from "@/lib/api/governance-schemas";
import { InfoTip } from "@/components/ui/tooltip";
import { JarvisContextPanel } from "@/components/nexus/jarvis-context";
import { JarvisOrbBadge } from "@/components/jarvis/jarvis-orb-badge";
import { workspaceContextFor } from "@/lib/nexus/workspace-context";
import {
  canSeeNavItem,
  filterPrimaryNavGroups,
  flatPrimaryEntries,
  resolveActiveNavHref,
  type NavGroupSpec,
} from "@/lib/navigation/primary";
import { CommandPalette, rememberRecentRoute } from "@/components/layout/command-palette";
import { UiPreferencesProvider, useUiPreferences } from "@/components/layout/preferences-context";

const NAV_ICONS: Record<string, LucideIcon> = {
  activity: Activity,
  badgeDollar: BadgeDollarSign,
  barChart3: BarChart3,
  bell: Bell,
  brain: Brain,
  bot: Bot,
  clipboardList: ClipboardList,
  cpu: Cpu,
  fileSearch: FileSearch,
  fileText: FileText,
  gauge: Gauge,
  handshake: Handshake,
  history: History,
  keyRound: KeyRound,
  landmark: Landmark,
  layout: LayoutDashboard,
  listChecks: ListChecks,
  mail: Mail,
  megaphone: Megaphone,
  messageSquare: MessageSquare,
  messageWarning: MessageSquareWarning,
  microscope: Microscope,
  network: Network,
  radar: Radar,
  receipt: Receipt,
  settings: Settings,
  shield: Shield,
  shieldAlert: ShieldAlert,
  sliders: SlidersHorizontal,
  sparkles: Sparkles,
  store: Store,
  trendingUp: TrendingUp,
  userX: UserX,
  users: Users,
  workflow: Workflow,
};

type ComplaintBadge = { count: number; urgent: boolean } | null;

function useComplaintBadge(enabled: boolean): ComplaintBadge {
  const stats = useAdminResource("feedbackStats", undefined, enabled);
  if (!stats.data) return null;
  return { count: stats.data.unanswered, urgent: stats.data.sla_breached > 0 };
}

function BrandLockup({ compact = false }: { compact?: boolean }) {
  return (
    <Link href="/" aria-label="BROKA NEXUS command center" className={cn("focus-ring flex items-center rounded-xl px-1.5 py-2", compact ? "justify-center" : "gap-3")}>
      <span className="nx-brand-mark">
        <img src="/assets/aistudio/ic_launcher_foreground_8cb57909.png" alt="" className="h-full w-full scale-[1.38] object-cover" />
      </span>
      {compact ? null : (
        <div className="min-w-0">
          <p className="font-display text-[17px] font-black leading-none tracking-[-0.045em] text-white">BROKA</p>
          <p className="mt-1 bg-gradient-to-r from-[#a895ff] to-[#55ddf2] bg-clip-text text-[9px] font-extrabold uppercase tracking-[0.3em] text-transparent">NEXUS</p>
        </div>
      )}
    </Link>
  );
}

function RailContent({
  groups,
  onNavigate,
  complaints,
  collapsed = false,
}: {
  groups: readonly NavGroupSpec[];
  onNavigate?: () => void;
  complaints: ComplaintBadge;
  collapsed?: boolean;
}) {
  const pathname = usePathname();
  const searchParams = useSearchParams();
  const currentSearch = searchParams.toString();
  const flat = useMemo(() => flatPrimaryEntries(groups), [groups]);
  const activeHref = useMemo(
    () => resolveActiveNavHref(flat, pathname, currentSearch),
    [flat, pathname, currentSearch],
  );

  const activeGroupKey = useMemo(() => {
    const found = groups.find((group) => group.items.some((item) => item.href === activeHref));
    return found?.key ?? groups[0]?.key ?? "overview";
  }, [groups, activeHref]);

  const [openGroups, setOpenGroups] = useState<Record<string, boolean>>(() => ({
    overview: true,
    [activeGroupKey]: true,
  }));

  useEffect(() => {
    setOpenGroups((prev) => (prev[activeGroupKey] ? prev : { ...prev, [activeGroupKey]: true }));
  }, [activeGroupKey]);

  function toggleGroup(key: string) {
    setOpenGroups((prev) => ({ ...prev, [key]: !prev[key] }));
  }

  return (
    <nav className={cn("scroll-thin flex-1 overflow-y-auto pb-4 pt-2", collapsed ? "px-2" : "px-3")} aria-label="Admin navigation">
      {groups.map((group) => {
        const GroupIcon = NAV_ICONS[group.icon] ?? LayoutDashboard;
        const hasActive = group.items.some((item) => item.href === activeHref);
        const isOpen = collapsed || Boolean(openGroups[group.key]) || hasActive;
        const groupComplaints = group.items.some((item) => item.badge === "complaints") && complaints && complaints.count > 0 ? complaints : null;

        return (
          <section key={group.key} className="nx-nav-group">
            {collapsed ? (
              <div className="mx-auto my-2 h-px w-6 bg-white/[0.08]" aria-hidden="true" />
            ) : (
              <button
                type="button"
                onClick={() => toggleGroup(group.key)}
                aria-expanded={isOpen}
                className="focus-ring flex w-full items-center justify-between gap-2 rounded-lg px-2.5 py-1.5 text-left text-[9.5px] font-extrabold uppercase tracking-[0.18em] text-slate-400 transition hover:bg-white/[0.03] hover:text-slate-200"
              >
                <span className="flex min-w-0 items-center gap-2">
                  <GroupIcon size={12} className="shrink-0 text-slate-500" aria-hidden="true" />
                  <span className="truncate">{group.label}</span>
                  {!isOpen && groupComplaints ? (
                    <span className={cn("h-1.5 w-1.5 rounded-full", groupComplaints.urgent ? "bg-rose-400" : "bg-[#947bff]")} aria-hidden="true" />
                  ) : null}
                </span>
                <ChevronDown size={12} className={cn("shrink-0 text-slate-500 transition-transform duration-150", isOpen && "rotate-180")} aria-hidden="true" />
              </button>
            )}
            {isOpen ? (
              <div className="mt-0.5 space-y-0.5">
                {group.items.map((item) => {
                  const isActive = item.href === activeHref;
                  const Icon = NAV_ICONS[item.icon] ?? LayoutDashboard;
                  const badge = item.badge === "complaints" && complaints && complaints.count > 0 ? complaints : null;
                  return (
                    <Link
                      key={`${group.key}:${item.href}:${item.label}`}
                      href={item.href}
                      onClick={onNavigate}
                      aria-current={isActive ? "page" : undefined}
                      aria-label={collapsed ? item.label : undefined}
                      title={collapsed ? `${item.label} · ${group.label}` : undefined}
                      className={cn("nx-nav-item", collapsed && "justify-center !px-1")}
                    >
                      <span className="nx-nav-icon" aria-hidden="true">
                        <Icon size={15} strokeWidth={isActive ? 2.2 : 1.7} />
                      </span>
                      {collapsed ? null : <span className="truncate">{item.label}</span>}
                      {badge ? (
                        <span
                          className={cn(
                            "rounded-full text-[9.5px] font-black tabular-nums",
                            collapsed ? "absolute right-0.5 top-0.5 h-2 w-2 p-0 text-transparent" : "ml-auto px-1.5 py-0.5",
                            badge.urgent ? "bg-rose-500 text-white shadow-[0_0_12px_rgba(251,113,133,0.6)]" : "bg-[#947bff]/30 text-[#efeaff]",
                          )}
                          aria-label={`${badge.count} awaiting a reply${badge.urgent ? ", some past deadline" : ""}`}
                          title={collapsed ? `${badge.count} awaiting a reply` : undefined}
                        >
                          {badge.count > 99 ? "99+" : badge.count}
                        </span>
                      ) : null}
                    </Link>
                  );
                })}
              </div>
            ) : null}
          </section>
        );
      })}
    </nav>
  );
}

function SystemStatus({ apiLabel, apiTone, streamLabel, streamRef, detail }: {
  apiLabel: string;
  apiTone: "success" | "warning" | "danger" | "neutral";
  streamLabel: string;
  streamRef: React.RefObject<HTMLSpanElement | null>;
  detail: string;
}) {
  return (
    <div className="nx-status-card" aria-label="System status">
      <div className="flex items-center justify-between gap-2">
        <p className="text-[9px] font-bold uppercase tracking-[0.18em] text-slate-400">System health</p>
        <div className="flex items-center gap-1.5">
          <InfoTip label="System status">{detail}</InfoTip>
          <span ref={streamRef} className="nx-pulse-dot" data-tone={apiTone === "success" ? "success" : apiTone === "danger" ? "danger" : apiTone === "warning" ? "warning" : "muted"} data-live="false" aria-hidden="true" />
        </div>
      </div>
      <div className="mt-1.5 space-y-1">
        <p className="flex items-center gap-1.5 text-[11px] font-semibold text-slate-200">
          <span className="nx-pulse-dot" data-tone={apiTone === "success" ? "success" : apiTone === "danger" ? "danger" : apiTone === "warning" ? "warning" : "muted"} aria-hidden="true" />
          <span className="truncate">{apiLabel}</span>
        </p>
        <p className="flex items-center gap-1.5 text-[10px] text-slate-400">
          <span className="nx-pulse-dot" data-tone={streamLabel === "Live" ? "success" : "muted"} data-live={streamLabel === "Live" ? "true" : "false"} aria-hidden="true" />
          <span className="truncate">Alert stream · {streamLabel}</span>
        </p>
      </div>
    </div>
  );
}

function UserFooter({ admin, collapsed = false }: { admin: AdminIdentity; collapsed?: boolean }) {
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  async function logout() {
    setBusy(true);
    await fetch("/api/auth/logout", { method: "POST", credentials: "same-origin" }).catch(() => undefined);
    router.replace("/login");
    router.refresh();
  }
  return (
    <div className={cn("border-t border-white/[0.07] p-3", collapsed && "px-2")}>
      <div className={cn("flex items-center rounded-xl border border-white/[0.07] bg-white/[0.03] p-2", collapsed ? "flex-col gap-2 px-1" : "gap-2.5")}>
        <span className="relative grid h-9 w-9 shrink-0 place-items-center rounded-full bg-gradient-to-br from-[#cfc6ff] to-[#7c63ff] text-[11px] font-black text-slate-950" aria-hidden="true">
          {admin.displayName.slice(0, 1).toUpperCase()}
          <span className="absolute -bottom-0.5 -right-0.5 h-2.5 w-2.5 rounded-full border-2 border-[#090c18] bg-emerald-400" />
        </span>
        {collapsed ? null : (
          <div className="min-w-0 flex-1">
            <p className="truncate text-[11.5px] font-semibold text-slate-100">{admin.displayName}</p>
            <p className="truncate text-[9.5px] text-slate-400">{admin.roleLabel}</p>
          </div>
        )}
        <button type="button" onClick={logout} disabled={busy} className="focus-ring rounded-md p-1.5 text-slate-400 transition hover:bg-white/5 hover:text-rose-300 disabled:opacity-50" aria-label="Log out" title={collapsed ? "Log out" : undefined}>
          <LogOut size={14} aria-hidden="true" />
        </button>
      </div>
    </div>
  );
}

function Breadcrumbs({ pathname, group }: { pathname: string; group?: string; title?: string }) {
  const segments = pathname.split("/").filter(Boolean);
  const root = segments[0];
  const isDetail = segments.length > 1;
  return (
    <nav aria-label="Breadcrumb" className="hidden min-w-0 items-center gap-1.5 whitespace-nowrap text-[10.5px] text-slate-400 xl:flex">
      {pathname === "/" ? (
        <><span className="text-slate-400">Overview</span><ChevronRight size={10} aria-hidden="true" /><span className="truncate text-slate-200">Command Center</span></>
      ) : (
        <>
          <Link href="/" className="focus-ring whitespace-nowrap rounded hover:text-slate-100">Command Center</Link>
          {root ? <><ChevronRight size={10} aria-hidden="true" /><span className="whitespace-nowrap text-slate-300">{group ?? formatRouteLabel(root)}</span></> : null}
          {isDetail || !group ? <><ChevronRight size={10} aria-hidden="true" /><span className="truncate text-slate-200">{formatRouteLabel(segments[1] ?? root ?? "")}</span></> : null}
        </>
      )}
    </nav>
  );
}

function HeaderProfileMenu({ admin }: { admin: AdminIdentity }) {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const menuRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    if (!open) return;
    function onPointerDown(event: MouseEvent) {
      if (menuRef.current && !menuRef.current.contains(event.target as Node)) setOpen(false);
    }
    function onKeyDown(event: KeyboardEvent) {
      if (event.key === "Escape") setOpen(false);
    }
    document.addEventListener("mousedown", onPointerDown);
    document.addEventListener("keydown", onKeyDown);
    return () => {
      document.removeEventListener("mousedown", onPointerDown);
      document.removeEventListener("keydown", onKeyDown);
    };
  }, [open]);

  async function logout() {
    setBusy(true);
    await fetch("/api/auth/logout", { method: "POST", credentials: "same-origin" }).catch(() => undefined);
    router.replace("/login");
    router.refresh();
  }

  return (
    <div ref={menuRef} className="relative ml-1 sm:ml-0.5">
      <button
        type="button"
        onClick={() => setOpen((prev) => !prev)}
        aria-expanded={open}
        aria-haspopup="menu"
        aria-label={`Account menu for ${admin.displayName}, ${admin.roleLabel}`}
        className="focus-ring flex items-center gap-2 rounded-full border border-[#947bff]/35 bg-[#7C3AED]/[0.12] p-0.5 transition hover:border-[#947bff]/60 hover:bg-[#7C3AED]/[0.2] md:py-1 md:pl-1 md:pr-2.5"
      >
        <span className="grid h-8 w-8 place-items-center rounded-full bg-gradient-to-br from-[#cfc6ff] via-[#947bff] to-[#6366f1] text-[11px] font-black text-slate-950 shadow-[0_0_14px_rgba(124,58,237,0.45)] sm:h-7 sm:w-7 sm:text-[10px]" aria-hidden="true">
          {admin.displayName.slice(0, 1).toUpperCase()}
        </span>
        <span className="hidden max-w-24 truncate text-[11px] font-semibold text-slate-200 md:inline">{admin.displayName}</span>
        <ChevronDown size={12} className="hidden text-slate-400 md:inline" aria-hidden="true" />
      </button>

      {open ? (
        <div role="menu" className="nx-panel absolute right-0 top-full z-50 mt-2 w-56 !rounded-xl p-1.5 shadow-2xl">
          <div className="border-b border-white/[0.07] px-3 py-2">
            <p className="truncate text-xs font-semibold text-white">{admin.displayName}</p>
            <p className="truncate text-[10.5px] text-slate-400">{admin.roleLabel}</p>
          </div>
          <div className="mt-1 space-y-0.5">
            <Link href="/settings" role="menuitem" onClick={() => setOpen(false)} className="focus-ring flex w-full items-center gap-2 rounded-lg px-3 py-2 text-xs font-medium text-slate-300 transition hover:bg-white/[0.05] hover:text-white">
              <Settings size={14} aria-hidden="true" />
              Settings
            </Link>
            <Link href="/settings?tab=preferences" role="menuitem" onClick={() => setOpen(false)} className="focus-ring flex w-full items-center gap-2 rounded-lg px-3 py-2 text-xs font-medium text-slate-300 transition hover:bg-white/[0.05] hover:text-white">
              <SlidersHorizontal size={14} aria-hidden="true" />
              Personal preferences
            </Link>
            <button type="button" role="menuitem" disabled={busy} onClick={logout} className="focus-ring flex w-full items-center gap-2 rounded-lg px-3 py-2 text-xs font-medium text-rose-300 transition hover:bg-rose-500/10 disabled:opacity-50">
              <LogOut size={14} aria-hidden="true" />
              {busy ? "Signing out…" : "Sign out"}
            </button>
          </div>
        </div>
      ) : null}
    </div>
  );
}

function AdminShellInner({
  children,
  admin,
  apiConfigured,
  permissions,
}: {
  children: React.ReactNode;
  admin: AdminIdentity;
  apiConfigured: boolean;
  permissions: readonly string[] | null;
}) {
  const [mobileOpen, setMobileOpen] = useState(false);
  const [paletteOpen, setPaletteOpen] = useState(false);
  const [paletteSeed, setPaletteSeed] = useState("");
  const [jarvisOpen, setJarvisOpen] = useState(false);
  const [collapsed, setCollapsed] = useState(false);
  const pathname = usePathname();
  const searchParams = useSearchParams();
  const { preferences } = useUiPreferences();

  const groups = useMemo(() => filterPrimaryNavGroups(permissions), [permissions]);
  const flat = useMemo(() => flatPrimaryEntries(groups), [groups]);
  const activeHref = useMemo(
    () => resolveActiveNavHref(flat, pathname, searchParams.toString()),
    [flat, pathname, searchParams],
  );
  const activeEntry = flat.find((entry) => entry.href === activeHref);
  const pageTitle = pathname === "/" ? "Command Center" : activeEntry?.label ?? pathname.split("/").filter(Boolean).map((part) => part.replaceAll("-", " ")).join(" / ");
  const groupLabel = activeEntry?.group;

  // A configured URL is not evidence of connectivity or contract
  // compatibility. Only a validated /health response may show green.
  const health = useAdminResource("health", undefined, apiConfigured);
  const unread = useUnreadAlerts(apiConfigured);
  const stream = useAlertsStream(apiConfigured);
  const complaints = useComplaintBadge(apiConfigured);
  const unreadCount = unread.data ?? 0;
  const apiState = !apiConfigured ? "not-configured" : health.isLoading ? "checking" : health.isSuccess ? "healthy" : "failed";
  const apiBadge = {
    "not-configured": { tone: "warning" as const, label: "API not configured", detail: "BROKA_API_URL is not set for this deployment." },
    checking: { tone: "neutral" as const, label: "Checking API", detail: "Verifying /health through the server proxy." },
    healthy: { tone: "success" as const, label: "API healthy", detail: "API health verified: the public /health endpoint responded and matched its contract. This does not prove every admin endpoint is deployed." },
    failed: { tone: "danger" as const, label: "API health failed", detail: "API health check failed: the BROKA API health response was unreachable or invalid." },
  }[apiState];
  const streamBadge = {
    connected: { tone: "success" as const, label: "Live", detail: "The persisted alert stream is connected. Alerts arrive without a page refresh." },
    connecting: { tone: "warning" as const, label: "Connecting", detail: "The alert stream is opening. Persisted alerts still load over HTTP." },
    offline: { tone: "neutral" as const, label: "Offline", detail: "The live alert stream is not connected. Alerts still refresh on demand; this is not proof of backend health." },
  }[stream.status === "connected" ? "connected" : stream.status === "connecting" ? "connecting" : "offline"];

  function toggleCollapsed() {
    setCollapsed((value) => !value);
  }

  useEffect(() => {
    function onKeydown(event: KeyboardEvent) {
      if ((event.metaKey || event.ctrlKey) && event.key.toLowerCase() === "k") {
        event.preventDefault();
        setPaletteSeed("");
        setPaletteOpen((open) => !open);
      } else if (event.key === "Escape") {
        setMobileOpen(false);
        setJarvisOpen(false);
      }
    }
    document.addEventListener("keydown", onKeydown);
    return () => document.removeEventListener("keydown", onKeydown);
  }, []);

  useEffect(() => { setMobileOpen(false); }, [pathname]);

  const currentQueryString = searchParams.toString();
  useEffect(() => {
    const href = currentQueryString ? `${pathname}?${currentQueryString}` : pathname;
    rememberRecentRoute({ href, label: pageTitle });
  }, [pathname, currentQueryString, pageTitle]);

  const streamRef = useRef<HTMLSpanElement | null>(null);
  const windowDays = searchParams.get("pulse") === "30" ? 30 : 7;
  const workspace = workspaceContextFor(pathname);
  const contextLabel = pathname === "/" ? "the Command Center" : workspace.label;

  const quickLinks = [
    { label: "Home", href: "/", icon: Home, active: pathname === "/" },
    { label: "Shops", href: "/stores", icon: Store, active: pathname.startsWith("/stores") || pathname.startsWith("/listings") },
    { label: "Orders", href: "/orders", icon: Package, active: pathname.startsWith("/orders") },
  ].filter((item) => {
    if (item.href === "/") return true;
    const match = flat.find((entry) => entry.href === item.href);
    return match ? canSeeNavItem(match, permissions) : permissions === null;
  });

  return (
    <div className="nx-app text-slate-100" data-density={preferences.density} data-reduce-motion={preferences.reduce_motion ? "true" : "false"}>
      <a className="skip-link print-hidden" href="#admin-main">Skip to main content</a>
      <div className="nx-canvas print-hidden" aria-hidden="true">
        <div className="nx-stars" />
        <div className="deck-grain" />
        <div className="deck-vignette" />
      </div>

      <aside
        className={cn("nx-rail print-hidden fixed inset-y-0 left-0 z-30 hidden flex-col transition-[width] duration-200 lg:flex", collapsed ? "w-[84px]" : "w-[268px]")}
        aria-label="Primary navigation"
      >
        <span className="nx-rail-edge" aria-hidden="true" />
        <div className={cn("flex items-center pt-4", collapsed ? "justify-center px-3" : "justify-between px-4")}>
          <BrandLockup compact={collapsed} />
          {collapsed ? null : (
            <button type="button" onClick={toggleCollapsed} className="focus-ring rounded-md p-1.5 text-slate-400 hover:bg-white/5 hover:text-slate-200" aria-label="Collapse navigation">
              <ChevronLeft size={16} aria-hidden="true" />
            </button>
          )}
        </div>
        {collapsed ? (
          <button type="button" onClick={toggleCollapsed} className="focus-ring mx-auto mt-2 rounded-md p-1.5 text-slate-400 hover:bg-white/5 hover:text-slate-200" aria-label="Expand navigation">
            <ChevronRight size={16} aria-hidden="true" />
          </button>
        ) : null}
        <RailContent groups={groups} complaints={complaints} collapsed={collapsed} />
        <div className={cn("px-3 pb-3", collapsed && "flex justify-center px-2")}>
          {collapsed ? (
            <InfoTip label="System status">{`${apiBadge.detail} ${streamBadge.detail}`}</InfoTip>
          ) : (
            <SystemStatus apiLabel={apiBadge.label} apiTone={apiBadge.tone} streamLabel={streamBadge.label} streamRef={streamRef} detail={`${apiBadge.detail} ${streamBadge.detail}`} />
          )}
        </div>
        <UserFooter admin={admin} collapsed={collapsed} />
      </aside>

      {mobileOpen ? <button type="button" className="fixed inset-0 z-40 bg-black/75 backdrop-blur-[2px] lg:hidden" aria-label="Close navigation" onClick={() => setMobileOpen(false)} /> : null}
      <aside inert={!mobileOpen} aria-hidden={!mobileOpen} className={cn("nx-rail print-hidden fixed inset-y-0 left-0 z-50 flex w-[300px] max-w-[88vw] flex-col shadow-2xl transition-transform lg:hidden", mobileOpen ? "translate-x-0" : "-translate-x-full")} aria-label="Mobile navigation">
        <div className="flex items-center justify-between px-4 pt-4">
          <BrandLockup />
          <button type="button" className="nx-icon-btn focus-ring" onClick={() => setMobileOpen(false)} aria-label="Close navigation"><X size={17} /></button>
        </div>
        <RailContent groups={groups} complaints={complaints} onNavigate={() => setMobileOpen(false)} />
        <div className="px-3 pb-3"><SystemStatus apiLabel={apiBadge.label} apiTone={apiBadge.tone} streamLabel={streamBadge.label} streamRef={streamRef} detail={`${apiBadge.detail} ${streamBadge.detail}`} /></div>
        <UserFooter admin={admin} />
      </aside>

      <div className={cn("relative z-10 min-h-screen transition-[padding] duration-200", collapsed ? "lg:pl-[84px]" : "lg:pl-[268px]")}>
        <header className="nx-header print-hidden">
          <button type="button" className="nx-icon-btn focus-ring max-sm:h-9 max-sm:w-9 lg:hidden" onClick={() => setMobileOpen(true)} aria-label="Open navigation" aria-expanded={mobileOpen}><Menu size={16} /></button>

          <Link href="/" className="flex min-w-0 items-center gap-1.5 sm:gap-2 lg:hidden" aria-label="BROKA NEXUS">
            <span className="h-[28px] w-[28px] shrink-0 overflow-hidden rounded-lg border border-[#947bff]/45 bg-[#040612] shadow-[0_0_16px_rgba(124,58,237,0.35)] sm:h-7 sm:w-7">
              <img src="/assets/aistudio/ic_launcher_foreground_8cb57909.png" alt="" className="h-full w-full scale-[1.38] object-cover" />
            </span>
            <span className="truncate font-display text-[13px] font-bold tracking-[-0.02em] text-white sm:text-sm">
              {pathname === "/" ? (
                <>BROKA <span className="bg-gradient-to-r from-[#a895ff] to-[#55ddf2] bg-clip-text text-transparent">NEXUS</span></>
              ) : pageTitle}
            </span>
          </Link>

          <div className="hidden min-w-0 shrink-0 lg:block">
            <Breadcrumbs pathname={pathname} group={groupLabel} />
            <p className="mt-0.5 truncate font-display text-[15px] font-bold tracking-[-0.02em] text-white">{pageTitle}</p>
          </div>

          <div className="ml-auto flex shrink-0 items-center justify-end sm:ml-0 sm:min-w-0 sm:flex-1 sm:justify-center sm:px-2 lg:px-4">
            <button
              type="button"
              onClick={() => { setPaletteSeed(""); setPaletteOpen(true); }}
              className="nx-search focus-ring sm:w-full sm:max-w-md"
              aria-label="Open command palette to search records or jump to a page"
            >
              <Search size={15} aria-hidden="true" />
              <span className="hidden min-w-0 flex-1 truncate text-left text-xs sm:block">Search users, shops, orders, payments…</span>
              <kbd className="hidden rounded border border-white/10 bg-black/30 px-1.5 py-0.5 text-[10px] text-slate-400 sm:inline">⌘ K</kbd>
            </button>
          </div>

          <div className="flex shrink-0 items-center gap-1.5 sm:gap-2">
            <span className="hidden items-center gap-1.5 rounded-full border border-white/[0.1] bg-white/[0.04] px-2.5 py-1.5 text-[9.5px] font-bold uppercase tracking-[0.14em] text-slate-200 xl:inline-flex">
              <span className="nx-pulse-dot" data-tone={apiBadge.tone === "success" ? "success" : apiBadge.tone === "danger" ? "danger" : apiBadge.tone === "warning" ? "warning" : "muted"} data-live={apiBadge.tone === "success" ? "true" : "false"} aria-hidden="true" />
              {apiBadge.label}
              <InfoTip label="Backend connectivity">{apiBadge.detail}</InfoTip>
            </span>
            <button type="button" onClick={() => setJarvisOpen(true)} className="nx-jarvis-btn focus-ring max-sm:h-9 max-sm:w-9 max-sm:justify-center max-sm:px-0" aria-label="Open contextual assistant panel" aria-expanded={jarvisOpen}>
              <JarvisOrbBadge size={20} tone={streamBadge.label === "Live" ? "live" : "idle"} />
              <span className="hidden sm:inline">Assistant</span>
              <span className="nx-pulse-dot hidden sm:inline-block" data-tone={streamBadge.label === "Live" ? "success" : "muted"} data-live={streamBadge.label === "Live" ? "true" : "false"} aria-hidden="true" />
            </button>
            {complaints && complaints.count > 0 ? (
              <Link href="/complaints" className={cn("nx-icon-btn focus-ring relative max-sm:h-9 max-sm:w-9", complaints.urgent && "!border-rose-400/40 !text-rose-200")} aria-label={`Open complaints, ${complaints.count} awaiting a reply`}>
                <MessageSquareWarning size={15} aria-hidden="true" />
                <span className={cn("absolute -right-1 -top-1 grid h-4 min-w-4 place-items-center rounded-full px-1 text-[9px] font-black text-white ring-2 ring-[#050713]", complaints.urgent ? "bg-rose-500" : "bg-[#7c63ff]")} aria-hidden="true">{complaints.count > 99 ? "99+" : complaints.count}</span>
              </Link>
            ) : null}
            <Link href="/alerts" className="nx-icon-btn focus-ring relative max-sm:h-9 max-sm:w-9" aria-label={unreadCount > 0 ? `Open alert centre, ${unreadCount} unread alerts` : "Open alert centre, no unread alerts"}>
              <Bell size={15} aria-hidden="true" />
              {unreadCount > 0 ? <span className="absolute -right-0.5 -top-0.5 grid h-[17px] min-w-[17px] place-items-center rounded-full bg-rose-500 px-1 text-[9px] font-black leading-none text-white ring-2 ring-[#050713]" aria-hidden="true">{unreadCount > 99 ? "99+" : unreadCount}</span> : null}
            </Link>
            <button type="button" onClick={() => setJarvisOpen((open) => !open)} className="nx-icon-btn focus-ring hidden xl:grid" aria-label="Toggle assistant context panel" aria-expanded={jarvisOpen}>
              <PanelRight size={17} aria-hidden="true" />
            </button>
            <HeaderProfileMenu admin={admin} />
          </div>
        </header>

        <main id="admin-main" className="mx-auto w-full max-w-[1720px] px-3 pb-24 pt-4 sm:px-5 lg:px-7 lg:py-6">
          <div key={pathname} className="deck-enter">
            {children}
          </div>
        </main>
      </div>

      <nav className="nx-bottom-nav print-hidden lg:hidden" aria-label="Mobile quick navigation">
        {quickLinks.map((item) => {
          const Icon = item.icon;
          return (
            <Link key={item.href} href={item.href} aria-current={item.active ? "page" : undefined} className="nx-bottom-nav-item focus-ring">
              <Icon size={18} aria-hidden="true" />
              <span>{item.label}</span>
            </Link>
          );
        })}
        <Link href="/alerts" aria-current={pathname === "/alerts" ? "page" : undefined} className="nx-bottom-nav-item focus-ring">
          <span className="relative">
            <Bell size={18} aria-hidden="true" />
            {unreadCount > 0 ? <span className="absolute -right-1.5 -top-1 h-2.5 w-2.5 rounded-full bg-rose-500 ring-2 ring-[#050713]" aria-hidden="true" /> : null}
          </span>
          <span>Alerts</span>
        </Link>
        <button type="button" onClick={() => setMobileOpen(true)} className="nx-bottom-nav-item focus-ring" aria-label="Open full navigation" aria-expanded={mobileOpen}>
          <MoreHorizontal size={18} aria-hidden="true" />
          <span>More</span>
        </button>
      </nav>

      {jarvisOpen ? (
        <>
          <button type="button" className="fixed inset-0 z-[55] bg-black/45 backdrop-blur-[1px]" aria-label="Close assistant panel" onClick={() => setJarvisOpen(false)} />
          <JarvisContextPanel
            contextLabel={contextLabel}
            windowDays={windowDays}
            areas={workspace.areas}
            prompts={workspace.prompts}
            onClose={() => setJarvisOpen(false)}
            onLocateRecords={(q) => {
              setJarvisOpen(false);
              setPaletteSeed(q.slice(0, 100));
              setPaletteOpen(true);
            }}
            className="nx-fade fixed inset-y-0 right-0 z-[56] w-full max-w-[380px] !rounded-none border-y-0 border-r-0 sm:inset-y-3 sm:right-3 sm:max-h-[calc(100dvh-1.5rem)] sm:!rounded-[1.2rem] sm:border"
          />
        </>
      ) : null}

      {paletteOpen ? (
        <CommandPalette
          key={paletteSeed || "palette-default"}
          onClose={() => setPaletteOpen(false)}
          permissions={permissions}
          initialQuery={paletteSeed}
        />
      ) : null}
    </div>
  );
}

export function AdminShell({
  children,
  admin,
  apiConfigured,
  permissions = null,
  initialPreferences,
}: {
  children: React.ReactNode;
  admin: AdminIdentity;
  apiConfigured: boolean;
  permissions?: readonly string[] | null;
  initialPreferences?: UiPreferences;
}) {
  return (
    <UiPreferencesProvider initialPreferences={initialPreferences}>
      <Suspense fallback={<div className="nx-app min-h-screen text-slate-100">{children}</div>}>
        <AdminShellInner admin={admin} apiConfigured={apiConfigured} permissions={permissions}>
          {children}
        </AdminShellInner>
      </Suspense>
    </UiPreferencesProvider>
  );
}
