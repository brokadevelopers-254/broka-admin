import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

const routerMock = { push: vi.fn(), replace: vi.fn(), refresh: vi.fn() };

vi.mock("next/navigation", () => ({
  useRouter: () => routerMock,
  usePathname: () => "/settings",
  useSearchParams: () => new URLSearchParams(""),
}));

vi.mock("@/components/dashboard/security/security-center", () => ({
  SecurityCenter: ({ initialTab }: { initialTab?: string }) => <div data-testid="security-center">SecurityCenter:{initialTab}</div>,
}));

import { AdminAuthStatusSchema, NotificationPrefsOutSchema, PlatformConfigOutSchema } from "@/lib/api/governance-schemas";
import { SettingsWorkspace } from "@/components/settings/settings-workspace";
import { UiPreferencesProvider, useUiPreferences } from "@/components/layout/preferences-context";

const authStatus = AdminAuthStatusSchema.parse({
  user_id: "admin-user-1",
  is_admin: true,
  mfa_enabled: true,
  mfa_verified: true,
  mfa_status: "verified",
  roles: ["super_admin"],
  direct_permissions: [],
  permissions: ["can_admin_summary", "can_manage_users"],
  recovery_codes_remaining: 8,
  reauthenticated: true,
  idle_timeout_seconds: 900,
  reauth_window_seconds: 300,
  session_mfa_max_age_seconds: 3600,
  session_id: "sess-1",
});

const platformData = PlatformConfigOutSchema.parse({
  server_controlled: true,
  editable_here: false,
  generated_at: "2026-12-25T12:00:00Z",
  note: "Server-owned configuration is read-only in the dashboard.",
  facts: [
    { key: "environment", label: "Environment", group: "Deployment", value: "production", kind: "text" },
    { key: "zetupay_enabled", label: "ZetuPay enabled", group: "Payments", value: true, kind: "bool" },
    { key: "email_enabled", label: "Email delivery enabled", group: "Communications", value: false, kind: "bool" },
  ],
});

const notifData = NotificationPrefsOutSchema.parse({
  preferences: {
    order_sms: { enabled: true, chosen: false, category: "transactional" },
    message_reminder_sms: { enabled: true, chosen: false, category: "transactional" },
    browser_push: { enabled: true, chosen: true, category: "transactional" },
    marketing_sms: { enabled: false, chosen: false, category: "marketing" },
    marketing_email: { enabled: false, chosen: false, category: "marketing" },
    announcement_email: { enabled: true, chosen: false, category: "announcement" },
  },
  browsers: [
    { id: "b-1", label: "Firefox on Linux", created_at: "2026-12-20T10:00:00Z", last_notified_at: null, this_session: true },
  ],
  web_push: { available: true },
  marketing_defaults: true,
});

function mockGetResources() {
  return vi.spyOn(globalThis, "fetch").mockImplementation(async (input, init) => {
    const url = String(input);
    if (url.includes("/admin/governance/platform-config")) {
      return new Response(JSON.stringify(platformData), { status: 200, headers: { "Content-Type": "application/json" } });
    }
    if (url.includes("/admin/governance/notification-preferences") && (!init?.method || init.method === "GET")) {
      return new Response(JSON.stringify(notifData), { status: 200, headers: { "Content-Type": "application/json" } });
    }
    return new Response("{}", { status: 404 });
  });
}

function renderSettings(initialTab: string, initialView?: string) {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  function Probe() {
    const { preferences } = useUiPreferences();
    return <output data-testid="density-probe">{preferences.density}|{String(preferences.reduce_motion)}</output>;
  }
  return render(
    <QueryClientProvider client={client}>
      <UiPreferencesProvider initialPreferences={{ density: "comfortable", reduce_motion: false, show_assistant_prompts: true }}>
        <Probe />
        <SettingsWorkspace initialStatus={authStatus} displayName="Amina Admin" initialTab={initialTab} initialView={initialView} />
      </UiPreferencesProvider>
    </QueryClientProvider>,
  );
}

describe("Phase 3.4 Settings workspace", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("separates all five settings sections and routes security deep links into SecurityCenter views", () => {
    const { rerender } = renderSettings("preferences");
    for (const label of ["Personal preferences", "Account settings", "Platform configuration", "Security configuration", "Notification preferences"]) {
      expect(screen.getByRole("link", { name: label })).toBeInTheDocument();
    }
    expect(screen.queryByRole("link", { name: /Operations/i })).toBeNull();

    const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    rerender(
      <QueryClientProvider client={client}>
        <UiPreferencesProvider>
          <SettingsWorkspace initialStatus={authStatus} displayName="Amina Admin" initialTab="security" initialView="roles" />
        </UiPreferencesProvider>
      </QueryClientProvider>,
    );
    expect(screen.getByTestId("security-center")).toHaveTextContent("SecurityCenter:roles");
  });

  it("saves personal density and reduced-motion preferences to the backend and updates live context", async () => {
    const fetchMock = vi.spyOn(globalThis, "fetch").mockResolvedValue(
      new Response(JSON.stringify({
        preferences: { density: "compact", reduce_motion: true, show_assistant_prompts: true },
        updated_at: "2026-12-25T12:30:00Z",
      }), { status: 200, headers: { "Content-Type": "application/json" } }),
    );
    renderSettings("preferences");
    expect(screen.getByTestId("density-probe")).toHaveTextContent("comfortable|false");

    fireEvent.click(screen.getByRole("radio", { name: "Compact" }));
    fireEvent.click(screen.getByRole("checkbox", { name: /Reduce interface motion/i }));
    fireEvent.click(screen.getByRole("button", { name: "Save preferences" }));

    await waitFor(() => expect(screen.getByTestId("density-probe")).toHaveTextContent("compact|true"));
    expect(fetchMock).toHaveBeenCalledWith("/api/broka/admin/governance/preferences", expect.objectContaining({
      method: "POST",
      body: JSON.stringify({ density: "compact", reduce_motion: true, show_assistant_prompts: true }),
    }));
    expect(screen.getAllByRole("status").map((n) => n.textContent).join(" ")).toMatch(/saved/i);
    fetchMock.mockRestore();
  });

  it("validates and updates display name on the account tab", async () => {
    const fetchMock = vi.spyOn(globalThis, "fetch").mockResolvedValue(
      new Response(JSON.stringify({ user_id: "admin-user-1", display_name: "Amina Updated", updated: true }), { status: 200, headers: { "Content-Type": "application/json" } }),
    );
    renderSettings("account");
    const input = screen.getByRole("textbox", { name: /Display name/i });
    fireEvent.change(input, { target: { value: "A" } });
    fireEvent.submit(input.closest("form")!);
    expect(await screen.findByRole("alert")).toHaveTextContent(/between 2 and 80/i);
    expect(fetchMock).not.toHaveBeenCalled();

    fireEvent.change(input, { target: { value: "Amina Updated" } });
    fireEvent.submit(input.closest("form")!);
    await waitFor(() => expect(fetchMock).toHaveBeenCalledTimes(1));
    expect(routerMock.refresh).toHaveBeenCalled();
    fetchMock.mockRestore();
  });

  it("renders platform configuration read-only without inputs or secrets", async () => {
    const fetchMock = mockGetResources();
    renderSettings("platform");
    await screen.findByText("ZetuPay enabled");
    const section = screen.getByRole("region", { name: "Payments configuration" });
    expect(within(section).getByText("ZetuPay enabled")).toBeInTheDocument();
    expect(within(section).getByText("Enabled")).toBeInTheDocument();
    expect(screen.getByRole("region", { name: "Communications configuration" }).textContent).toContain("Disabled");
    expect(screen.getByText(/Server-controlled configuration/)).toBeInTheDocument();
    expect(document.querySelector('section[aria-label$="configuration"] input')).toBeNull();
    fetchMock.mockRestore();
  });

  it("updates notification consent preferences through the real consent endpoint", async () => {
    const updated = structuredClone(notifData);
    updated.preferences.marketing_sms.enabled = true;
    updated.preferences.marketing_sms.chosen = true;
    const fetchMock = vi.spyOn(globalThis, "fetch").mockImplementation(async (input, init) => {
      if (String(input).includes("/admin/governance/notification-preferences")) {
        const body = init?.method === "POST" ? updated : notifData;
        return new Response(JSON.stringify(body), { status: 200, headers: { "Content-Type": "application/json" } });
      }
      if (String(input).includes("/admin/governance/platform-config")) {
        return new Response(JSON.stringify(platformData), { status: 200, headers: { "Content-Type": "application/json" } });
      }
      return new Response("{}", { status: 404 });
    });
    renderSettings("notifications");
    await screen.findByText("Firefox on Linux");
    const sw = screen.getByRole("switch", { name: "Marketing SMS (offers & promotions)" });
    expect(sw).toHaveAttribute("aria-checked", "false");

    fireEvent.click(sw);
    await waitFor(() => expect(sw).toHaveAttribute("aria-checked", "true"));
    expect(fetchMock).toHaveBeenCalledWith("/api/broka/admin/governance/notification-preferences", expect.objectContaining({
      method: "POST",
      body: JSON.stringify({ marketing_sms: true }),
    }));
    fetchMock.mockRestore();
  });
});
