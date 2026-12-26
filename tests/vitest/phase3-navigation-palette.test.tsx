import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { existsSync, readFileSync } from "node:fs";
import { resolve } from "node:path";
import { beforeEach, describe, expect, it, vi } from "vitest";

const routerMock = { push: vi.fn(), replace: vi.fn(), refresh: vi.fn() };
let pathnameMock = "/";
let searchMock = "";

vi.mock("next/navigation", () => ({
  useRouter: () => routerMock,
  usePathname: () => pathnameMock,
  useSearchParams: () => new URLSearchParams(searchMock),
}));

vi.mock("@/hooks/use-alerts-stream", () => ({
  useAlertsStream: () => ({ status: "offline" }),
}));
vi.mock("@/hooks/use-alerts", () => ({
  useUnreadAlerts: () => ({ data: 0 }),
}));
vi.mock("@/components/nexus/jarvis-context", () => ({
  JarvisContextPanel: ({ contextLabel }: { contextLabel: string }) => <div data-testid="jarvis-panel">{contextLabel}</div>,
}));

import {
  PRIMARY_NAV_GROUPS,
  canSeeNavItem,
  filterPrimaryNavGroups,
  flatPrimaryEntries,
  resolveActiveNavHref,
} from "@/lib/navigation/primary";
import { WORKSPACE_ROUTES } from "@/lib/workspaces";
import { AdminSearchResponseSchema } from "@/lib/api/governance-schemas";
import { CommandPalette } from "@/components/layout/command-palette";
import { AdminShell } from "@/components/layout/admin-shell";

function renderWithClient(ui: React.ReactElement) {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return render(<QueryClientProvider client={client}>{ui}</QueryClientProvider>);
}

const adminIdentity = { isAdmin: true as const, displayName: "Amina Admin", roleLabel: "Super admin" };

const searchFixture = {
  query: "amina",
  generated_at: "2026-12-25T12:00:00Z",
  groups: [
    {
      key: "users",
      label: "Users",
      items: [
        { id: "u-1", title: "Amina Yusuf", subtitle: "amina@example.com · +254700000001", badge: "active", href: "/users/u-1" },
      ],
      has_more: false,
    },
    {
      key: "payments",
      label: "Payments",
      items: [
        { id: "p-1", title: "PAY-0091", subtitle: "KES 4,500 · mpesa", badge: "success", href: "/payments?search=PAY-0091" },
      ],
      has_more: true,
    },
  ],
  searched_groups: ["users", "payments"],
  restricted_groups: ["Audit logs"],
};

describe("Phase 3.1 primary navigation model", () => {
  it("defines the seven required workspaces in order with no parallel Jarvis hierarchy", () => {
    expect(PRIMARY_NAV_GROUPS.map((g) => g.label)).toEqual([
      "Overview",
      "Marketplace & Commerce",
      "Trust & Support",
      "Communications",
      "Finance & Providers",
      "Intelligence & Reports",
      "System & Security",
    ]);
    expect(PRIMARY_NAV_GROUPS.some((g) => /jarvis mode/i.test(g.label))).toBe(false);
  });

  it("routes every navigation target to a real page or registered workspace route", () => {
    const dashDir = resolve(process.cwd(), "app/(dashboard)");
    for (const group of PRIMARY_NAV_GROUPS) {
      for (const item of group.items) {
        const [path] = item.href.split("?");
        expect(path.startsWith("/")).toBe(true);
        if (path === "/") continue;
        const hasOwnPage = existsSync(resolve(dashDir, `.${path}/page.tsx`));
        const slug = path.replace(/^\//, "");
        const registered = WORKSPACE_ROUTES.has(slug);
        expect(hasOwnPage || registered, `Unresolved nav target ${item.href}`).toBe(true);
      }
    }
  });

  it("filters items and empty groups by any-of permissions and fails open only when permissions are unknown", () => {
    const all = filterPrimaryNavGroups(null);
    expect(all).toHaveLength(7);
    expect(canSeeNavItem({ label: "Users", href: "/users", icon: "users", permissions: ["can_manage_users", "can_view_admin_users"] }, ["can_view_admin_users"])).toBe(true);

    const summaryOnly = filterPrimaryNavGroups(["can_admin_summary"]);
    const labels = summaryOnly.flatMap((g) => g.items.map((i) => i.label));
    expect(labels).toContain("Critical alerts");
    expect(labels).not.toContain("Users");
    expect(labels).not.toContain("Shops");
    expect(summaryOnly.every((g) => g.items.length > 0)).toBe(true);
  });

  it("resolves the most-specific query-matching navigation item without double highlighting", () => {
    const flat = flatPrimaryEntries();
    expect(resolveActiveNavHref(flat, "/listings", "sort=popular")).toBe("/listings?sort=popular");
    expect(resolveActiveNavHref(flat, "/listings", "sort=popular&tab=listings")).toBe("/listings?sort=popular");
    expect(resolveActiveNavHref(flat, "/listings", "sort=price_desc")).toBe("/listings");
    expect(resolveActiveNavHref(flat, "/users", "type=suspended")).toBe("/users?type=suspended");
    expect(resolveActiveNavHref(flat, "/users", "type=admin")).toBe("/users");
    expect(resolveActiveNavHref(flat, "/orders/", "")).toBe("/orders");
  });
});

describe("Phase 3.3 command palette", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    pathnameMock = "/";
    searchMock = "";
  });

  it("enforces safe relative result hrefs in the schema (no protocol-relative or script URLs)", () => {
    const bad = structuredClone(searchFixture);
    bad.groups[0].items[0].href = "//evil.example.com/phish";
    expect(AdminSearchResponseSchema.safeParse(bad).success).toBe(false);
  });

  it("searches server-side on debounce, renders identifying subtitles/badges, navigates by keyboard and respects Esc", async () => {
    const onClose = vi.fn();
    const fetchMock = vi.spyOn(globalThis, "fetch").mockImplementation(async (input) => {
      const url = String(input);
      if (url.startsWith("/api/broka/admin/search?")) {
        return new Response(JSON.stringify(searchFixture), { status: 200, headers: { "Content-Type": "application/json" } });
      }
      return new Response("{}", { status: 404 });
    });

    renderWithClient(<CommandPalette onClose={onClose} permissions={null} />);
    const input = screen.getByRole("combobox", { name: "Command" });
    expect(input).toHaveFocus();

    fireEvent.change(input, { target: { value: "amina" } });
    await waitFor(() => expect(screen.getByText("Amina Yusuf")).toBeInTheDocument(), { timeout: 3000 });
    expect(fetchMock).toHaveBeenCalledWith(
      expect.stringContaining("/api/broka/admin/search?q=amina&per_group=4"),
      expect.objectContaining({ credentials: "same-origin" }),
    );
    expect(screen.getByText(/amina@example\.com/)).toBeInTheDocument();
    expect(screen.getByText(/Hidden by your permissions: Audit logs/)).toBeInTheDocument();

    // Move selection down until PAY-0091 option is active, then press Enter.
    fireEvent.keyDown(input, { key: "ArrowDown" });
    fireEvent.keyDown(input, { key: "ArrowDown" });
    fireEvent.keyDown(input, { key: "ArrowUp" });
    fireEvent.keyDown(input, { key: "Enter" });
    await waitFor(() => expect(routerMock.push).toHaveBeenCalled());
    expect(onClose).toHaveBeenCalledTimes(1);

    onClose.mockClear();
    fireEvent.keyDown(input, { key: "Escape" });
    expect(onClose).toHaveBeenCalledTimes(1);
    fetchMock.mockRestore();
  });

  it("hides pages and directory shortcuts outside permissions and falls back to page search on server failure", async () => {
    const fetchMock = vi.spyOn(globalThis, "fetch").mockResolvedValue(
      new Response(JSON.stringify({ detail: "Forbidden" }), { status: 403, headers: { "Content-Type": "application/json" } }),
    );
    renderWithClient(<CommandPalette onClose={vi.fn()} permissions={["can_view_feedback"]} />);

    expect(screen.queryByText("Users")).toBeNull();
    expect(screen.getByText("Complaints")).toBeInTheDocument();

    fireEvent.change(screen.getByRole("combobox", { name: "Command" }), { target: { value: "complaints" } });
    await waitFor(() => expect(fetchMock).toHaveBeenCalled(), { timeout: 3000 });
    await waitFor(() => expect(screen.getByText(/Record search is unavailable right now/)).toBeInTheDocument());
    expect(screen.getAllByText(/Complaints/).length).toBeGreaterThan(0);
    fetchMock.mockRestore();
  });
});

describe("Phase 3 shell integration", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    pathnameMock = "/";
    searchMock = "";
    vi.spyOn(globalThis, "fetch").mockResolvedValue(
      new Response(JSON.stringify({ status: "ok" }), { status: 200, headers: { "Content-Type": "application/json" } }),
    );
  });

  it("renders seven workspace groups, preferences attributes, accessible landmarks and Ctrl+K palette", async () => {
    const shellClient = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    const { container } = render(
      <QueryClientProvider client={shellClient}>
      <AdminShell
        admin={adminIdentity}
        apiConfigured={true}
        permissions={null}
        initialPreferences={{ density: "compact", reduce_motion: true, show_assistant_prompts: false }}
      >
        <p>Workspace child</p>
      </AdminShell>
      </QueryClientProvider>,
    );

    const nav = screen.getByRole("navigation", { name: "Admin navigation" });
    for (const label of ["Overview", "Marketplace & Commerce", "Trust & Support", "Communications", "Finance & Providers", "Intelligence & Reports", "System & Security"]) {
      expect(Array.from(nav.querySelectorAll("button")).some((b) => b.textContent?.includes(label))).toBe(true);
    }
    expect(nav.textContent).not.toContain("Jarvis Mode");
    expect(screen.getByRole("link", { name: "Skip to main content" })).toHaveAttribute("href", "#admin-main");
    expect(container.querySelector("main#admin-main")).not.toBeNull();
    expect(container.querySelector(".nx-app")).toHaveAttribute("data-density", "compact");
    expect(container.querySelector(".nx-app")).toHaveAttribute("data-reduce-motion", "true");
    expect(readFileSync(resolve(process.cwd(), "app/(dashboard)/settings/page.tsx"), "utf8")).toContain("SettingsWorkspace");

    fireEvent.keyDown(document, { key: "k", ctrlKey: true });
    await waitFor(() => expect(screen.getByRole("dialog", { name: "Command palette" })).toBeInTheDocument());
    expect(screen.getByRole("combobox", { name: "Command" })).toHaveFocus();
  });
});
