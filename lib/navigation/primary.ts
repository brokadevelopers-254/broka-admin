// Primary information architecture: seven workspaces for the whole dashboard.
//
// Every pre-existing destination remains reachable inside one of the seven
// groups. Jarvis is not a parallel navigation hierarchy: one assistant entry
// plus the persistent header/context panel lead into it.

export const ADMIN_SUMMARY = "can_admin_summary";

export type NavPermission = string;
export type NavBadge = "complaints";
export type NavItemSpec = {
  label: string;
  href: string;
  icon: string;
  badge?: NavBadge;
  /** Any-of permission strings. Omitted = visible to every signed-in admin. */
  permissions?: readonly NavPermission[];
};
export type NavGroupSpec = { key: string; label: string; icon: string; items: readonly NavItemSpec[] };

export const PRIMARY_NAV_GROUPS: readonly NavGroupSpec[] = [
  {
    key: "overview",
    label: "Overview",
    icon: "layout",
    items: [
      { label: "Command Center", href: "/", icon: "layout" },
      { label: "Operational snapshots", href: "/operations", icon: "activity", permissions: [ADMIN_SUMMARY] },
      { label: "Critical alerts", href: "/alerts", icon: "bell", permissions: [ADMIN_SUMMARY] },
      { label: "Daily priorities", href: "/reports", icon: "fileText", permissions: [ADMIN_SUMMARY] },
    ],
  },
  {
    key: "marketplace",
    label: "Marketplace & Commerce",
    icon: "store",
    items: [
      { label: "Shops", href: "/stores", icon: "store", permissions: ["can_view_admin_stores", "can_manage_admin_stores"] },
      { label: "Listings", href: "/listings", icon: "listChecks", permissions: ["can_view_admin_listings", "can_moderate_admin_listings"] },
      { label: "Popular listings", href: "/listings?sort=popular", icon: "trendingUp", permissions: ["can_view_admin_listings", "can_moderate_admin_listings"] },
      { label: "Featured placements", href: "/listings?tab=featured", icon: "sparkles", permissions: ["can_view_admin_listings", "can_moderate_admin_listings"] },
      { label: "Repeat offenders", href: "/listings?tab=offenders", icon: "shieldAlert", permissions: ["can_view_admin_listings", "can_moderate_admin_listings"] },
      { label: "Orders", href: "/orders", icon: "clipboardList", permissions: ["can_view_store_orders_admin", "can_investigate_store_orders_admin"] },
      { label: "Seller performance", href: "/market", icon: "barChart3", permissions: [ADMIN_SUMMARY] },
      { label: "Deals", href: "/deals", icon: "handshake", permissions: ["can_view_transactions"] },
    ],
  },
  {
    key: "trust",
    label: "Trust & Support",
    icon: "shield",
    items: [
      { label: "Users", href: "/users", icon: "users", permissions: ["can_manage_users", "can_view_admin_users"] },
      { label: "Complaints", href: "/complaints", icon: "messageWarning", badge: "complaints", permissions: ["can_view_feedback", "can_manage_feedback"] },
      { label: "Fraud", href: "/fraud", icon: "shieldAlert", permissions: ["can_manage_users"] },
      { label: "Disputes", href: "/disputes", icon: "fileSearch", permissions: ["can_view_all_disputes"] },
      { label: "Account moderation", href: "/users?type=suspended", icon: "userX", permissions: ["can_manage_users", "can_manage_account_status"] },
      { label: "Investigations", href: "/investigate", icon: "microscope", permissions: ["can_view_admin_stores", "can_view_admin_listings", "can_view_store_orders_admin"] },
    ],
  },
  {
    key: "communications",
    label: "Communications",
    icon: "megaphone",
    // Eight unified Communications Centre destinations (spec 4.3). Each opens
    // the right tab/channel inside /communications, with existing email reply
    // and standalone broadcast tools kept directly reachable too.
    items: [
      { label: "Customer support", href: "/communications?tab=support", icon: "messageWarning", permissions: ["can_view_feedback", "can_manage_feedback", "can_view_communications"] },
      { label: "Store & buyer oversight", href: "/communications?tab=oversight", icon: "messageSquare", permissions: ["can_view_store_orders_admin", "can_investigate_store_orders_admin"] },
      { label: "SMS campaigns", href: "/communications?tab=sms-email&channel=sms", icon: "messageSquare", permissions: ["can_view_admin_broadcasts"] },
      { label: "Email campaigns", href: "/communications?tab=sms-email&channel=email", icon: "mail", permissions: ["can_view_admin_broadcasts"] },
      { label: "Browser push notifications", href: "/communications?tab=deliveries&channel=web_push", icon: "bell", permissions: ["can_view_communications", "can_manage_communications"] },
      { label: "Mobile push notifications", href: "/communications?channel=push", icon: "radio", permissions: ["can_view_communications", "can_manage_communications"] },
      { label: "Platform announcements", href: "/communications?type=announcement", icon: "megaphone", permissions: ["can_view_communications", "can_manage_communications"] },
      { label: "Delivery failures & diagnostics", href: "/communications?tab=deliveries", icon: "gauge", permissions: ["can_view_communications", "can_manage_communications"] },
      { label: "Email Reply", href: "/email-reply", icon: "mail", permissions: ["can_send_admin_email"] },
      { label: "Broadcast history", href: "/notifications?tab=history", icon: "history", permissions: ["can_view_admin_broadcasts"] },
    ],
  },
  {
    key: "finance",
    label: "Finance & Providers",
    icon: "landmark",
    items: [
      { label: "Revenue", href: "/revenue", icon: "barChart3", permissions: ["can_view_financial_records", "can_view_transactions"] },
      { label: "Production costs", href: "/production-costs", icon: "receipt", permissions: ["can_manage_costs", "can_view_financial_records"] },
      { label: "Payments", href: "/payments", icon: "landmark", permissions: ["can_view_transactions"] },
      { label: "Financial integrity", href: "/finance-integrity", icon: "badgeDollar", permissions: ["can_view_financial_records"] },
      { label: "Escrow providers", href: "/escrow-providers", icon: "landmark", permissions: ["can_view_escrow_providers", "can_manage_escrow_providers"] },
      { label: "Transactions", href: "/transactions", icon: "receipt", permissions: ["can_view_transactions"] },
    ],
  },
  {
    key: "intelligence",
    label: "Intelligence & Reports",
    icon: "radar",
    items: [
      { label: "Marketplace intelligence", href: "/market", icon: "radar", permissions: [ADMIN_SUMMARY] },
      { label: "Platform intelligence", href: "/intelligence?tab=platform", icon: "radar", permissions: [ADMIN_SUMMARY] },
      { label: "Historical analytics", href: "/intelligence?tab=historical", icon: "trendingUp", permissions: [ADMIN_SUMMARY] },
      { label: "Business intelligence", href: "/intelligence?tab=demand", icon: "brain", permissions: [ADMIN_SUMMARY] },
      { label: "Growth", href: "/growth", icon: "trendingUp", permissions: [ADMIN_SUMMARY] },
      { label: "Zeno analytics", href: "/zeno/activity", icon: "bot", permissions: [ADMIN_SUMMARY] },
      { label: "AI savings", href: "/zeno/savings", icon: "cpu", permissions: [ADMIN_SUMMARY] },
      { label: "Operational reports", href: "/reports/builder", icon: "fileText", permissions: [ADMIN_SUMMARY] },
      { label: "Report archive", href: "/reports", icon: "fileText", permissions: [ADMIN_SUMMARY] },
      { label: "Platform analytics", href: "/analytics/platform", icon: "barChart3", permissions: [ADMIN_SUMMARY] },
      { label: "Marketplace analytics", href: "/analytics/marketplace", icon: "barChart3", permissions: [ADMIN_SUMMARY] },
      { label: "User analytics", href: "/analytics/users", icon: "users", permissions: [ADMIN_SUMMARY] },
      { label: "Assistant (Jarvis)", href: "/assistant", icon: "sparkles", permissions: ["can_use_admin_zeno", ADMIN_SUMMARY] },
    ],
  },
  {
    key: "system",
    label: "System & Security",
    icon: "settings",
    items: [
      { label: "Service health", href: "/service-health", icon: "gauge", permissions: [ADMIN_SUMMARY] },
      { label: "Administrators", href: "/settings?tab=security&view=administrators", icon: "users", permissions: ["can_view_administrators", "can_promote_admin"] },
      { label: "Permissions", href: "/settings?tab=security&view=roles", icon: "keyRound", permissions: ["can_view_administrators", "can_promote_admin"] },
      { label: "Approvals", href: "/settings?tab=security&view=approvals", icon: "listChecks" },
      { label: "Audit logs", href: "/audit-logs", icon: "clipboardList", permissions: ["can_view_admin_audit_logs"] },
      { label: "Background jobs", href: "/operations?focus=jobs", icon: "workflow", permissions: [ADMIN_SUMMARY] },
      { label: "Security settings", href: "/settings?tab=security", icon: "shieldAlert" },
      { label: "Configuration", href: "/settings?tab=platform", icon: "sliders" },
      { label: "Personal preferences", href: "/settings?tab=preferences", icon: "settings" },
      { label: "E-Confirm diagnostics", href: "/diagnostics", icon: "gauge", permissions: [ADMIN_SUMMARY] },
      { label: "Client IP diagnostics", href: "/diagnostics/client-ip", icon: "network", permissions: ["can_override_escrow"] },
      { label: "Events", href: "/events", icon: "activity", permissions: [ADMIN_SUMMARY] },
      { label: "Workflow versions", href: "/workflow-versions", icon: "network", permissions: [ADMIN_SUMMARY] },
    ],
  },
] as const;

export type FlatNavEntry = NavItemSpec & { group: string; groupKey: string };

export function flatPrimaryEntries(groups: readonly NavGroupSpec[] = PRIMARY_NAV_GROUPS): FlatNavEntry[] {
  return groups.flatMap((group) =>
    group.items.map((item) => ({ ...item, group: group.label, groupKey: group.key })),
  );
}

/** `permissions === null` means "not fetched from this backend": fail open on links only. */
export function canSeeNavItem(item: NavItemSpec, permissions: readonly string[] | null): boolean {
  if (!item.permissions?.length || permissions === null) return true;
  return item.permissions.some((permission) => permissions.includes(permission));
}

export function filterPrimaryNavGroups(
  permissions: readonly string[] | null,
): NavGroupSpec[] {
  return PRIMARY_NAV_GROUPS.map((group) => ({
    ...group,
    items: group.items.filter((item) => canSeeNavItem(item, permissions)),
  })).filter((group) => group.items.length > 0);
}

/**
 * Most-specific match wins: an item with query params is eligible only when
 * every one of its query values is present in currentSearch, and beats a
 * bare-path item for the same pathname. Ties go to the first listed entry, so
 * two nav links never highlight at once.
 */
export function resolveActiveNavHref(
  entries: readonly { href: string }[],
  pathname: string,
  currentSearch: string,
): string | null {
  const cleanPath = pathname.length > 1 ? pathname.replace(/\/+$/, "") : pathname;
  const current = new URLSearchParams(currentSearch);
  let best: { href: string; score: number } | null = null;
  for (const entry of entries) {
    const [rawPath, rawQuery] = entry.href.split("?");
    const path = rawPath.length > 1 ? rawPath.replace(/\/+$/, "") : rawPath;
    if (path !== cleanPath) continue;
    const target = new URLSearchParams(rawQuery ?? "");
    let ok = true;
    let score = 1;
    for (const [key, value] of target.entries()) {
      if (current.get(key) !== value) { ok = false; break; }
      score += 1;
    }
    if (!ok) continue;
    if (!best || score > best.score) best = { href: entry.href, score };
  }
  return best?.href ?? null;
}

export function isWorkspaceRootKnown(pathname: string): string {
  const root = pathname.split("/").filter(Boolean)[0] ?? "";
  const entry = flatPrimaryEntries().find((e) => e.href === `/${root}` && !e.href.includes("?"));
  return entry?.label ?? "";
}
