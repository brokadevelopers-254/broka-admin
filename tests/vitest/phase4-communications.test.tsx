import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import type { ReactNode } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { ConversationOversightPanel } from "@/components/dashboard/communications/conversation-oversight-panel";
import { CrossChannelDeliverySummary } from "@/components/dashboard/communications/cross-channel-delivery-summary";
import CommunicationsPage from "@/app/(dashboard)/communications/page";
import {
  conversationThreadFixture,
  conversationsListFixture,
  deliverySummaryFixture,
} from "./fixtures/phase4";

// Keep the page's own tab state machine real, stub heavy child desks that have
// their own dedicated suites (notifications-workspace / complaints / delivery board).
vi.mock("@/components/notifications/notifications-workspace", () => ({
  NotificationsWorkspace: ({ initialChannel }: { initialChannel?: string }) => (
    <div data-testid="notifications-workspace-stub" data-channel={initialChannel}>Broadcast composer</div>
  ),
}));
vi.mock("@/components/complaints/complaints-desk", () => ({
  ComplaintsDesk: () => <div data-testid="complaints-desk-stub">Complaints desk</div>,
}));
vi.mock("@/components/dashboard/communications/delivery-monitoring-panel", () => ({
  DeliveryMonitoringPanel: () => <div data-testid="delivery-monitoring-panel-stub">Delivery board</div>,
}));

function jsonResponse(payload: unknown, status = 200) {
  return new Response(JSON.stringify(payload), { status, headers: { "content-type": "application/json" } });
}

function renderWithQuery(ui: ReactNode) {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false, refetchOnWindowFocus: false } } });
  function Wrapper({ children }: { children: ReactNode }) {
    return <QueryClientProvider client={client}>{children}</QueryClientProvider>;
  }
  return render(ui, { wrapper: Wrapper });
}

function tileValue(card: HTMLElement, label: string): string | null {
  const labelEl = within(card).getByText(label);
  return labelEl.parentElement?.querySelector("p.font-mono, p.text-lg")?.textContent ?? null;
}

beforeEach(() => {
  window.history.replaceState({}, "", "/communications");
});

afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

describe("CrossChannelDeliverySummary (spec 4.4)", () => {
  it("separates created, accepted, delivered, read, failed, expired and opt-out evidence across channels", async () => {
    const fetchMock = vi.fn(async (input: RequestInfo | URL) => {
      const url = String(input);
      if (url.startsWith("/api/broka/admin/delivery/summary")) return jsonResponse(deliverySummaryFixture);
      return jsonResponse({}, 404);
    });
    vi.stubGlobal("fetch", fetchMock);

    renderWithQuery(<CrossChannelDeliverySummary />);

    await screen.findByTestId("delivery-channel-sms");
    const sms = screen.getByTestId("delivery-channel-sms");
    expect(tileValue(sms, "Created")).toBe("200");
    expect(tileValue(sms, "Provider accepted")).toBe("120");
    expect(tileValue(sms, "Delivered (timestamp)")).toBe("85");
    expect(tileValue(sms, "Failed")).toBe("10");
    expect(tileValue(sms, "Expired")).toBe("4");
    expect(tileValue(sms, "Skipped (opt-out)")).toBe("6");
    expect(sms.textContent).toContain("Accepted by provider — NOT delivery. 30 accepted & not yet delivered.");
    expect(sms.textContent).toContain("Duplicate idempotency rows: 0");
    expect(sms.textContent).toContain("Broadcast created 150");
    expect(sms.textContent).toContain("Transactional created 50");

    const mobile = screen.getByTestId("delivery-channel-mobile_push");
    expect(mobile).toHaveTextContent("FCM returns a message id on acceptance");
    expect(tileValue(mobile, "Provider accepted")).toBe("480");
    expect(tileValue(mobile, "Delivered (timestamp)")).toBe("0");
    expect(tileValue(mobile, "Read (read_at)")).toBe("120");

    const webPush = screen.getByTestId("delivery-channel-web_push");
    expect(tileValue(webPush, "Provider accepted")).toBe("55");
    expect(tileValue(webPush, "Read / opened")).toBe("9");

    const inApp = screen.getByTestId("delivery-channel-in_app");
    expect(tileValue(inApp, "Delivered in feed")).toBe("295");
    expect(tileValue(inApp, "Read (read_at)")).toBe("140");

    expect(screen.getByText("INVALID_NUMBER")).toBeInTheDocument();
    expect(screen.getByText("provider rejected")).toBeInTheDocument();
    expect(
      screen.getByText((_, el) => el?.tagName === "SPAN" && el.textContent === "sms_marketing: opted out / disabled (12)"),
    ).toBeInTheDocument();

    // Initial fetch asked for days=7; changing window asks for days=30.
    expect(fetchMock).toHaveBeenCalledWith(expect.stringContaining("/api/broka/admin/delivery/summary?days=7"), expect.anything());
    fireEvent.change(screen.getByRole("combobox"), { target: { value: "30" } });
    await waitFor(() =>
      expect(fetchMock).toHaveBeenCalledWith(expect.stringContaining("/api/broka/admin/delivery/summary?days=30"), expect.anything()),
    );
  });

  it("explains when backend endpoint is missing and offers retry on 502", async () => {
    vi.stubGlobal("fetch", vi.fn(async () => jsonResponse({ code: "path_not_allowlisted", message: "no route" }, 404)));
    const first = renderWithQuery(<CrossChannelDeliverySummary />);
    expect(await screen.findByText(/Cross-channel delivery summary needs the upgraded BROKA API/)).toBeInTheDocument();
    first.unmount();

    const fetchMock = vi.fn(async () => jsonResponse({ message: "Upstream unreachable" }, 502));
    vi.stubGlobal("fetch", fetchMock);
    renderWithQuery(<CrossChannelDeliverySummary />);
    expect(await screen.findByText("Upstream unreachable")).toBeInTheDocument();
    const before = fetchMock.mock.calls.length;
    fireEvent.click(screen.getByRole("button", { name: "Retry summary" }));
    await waitFor(() => expect(fetchMock.mock.calls.length).toBeGreaterThan(before));
  });
});

describe("ConversationOversightPanel (spec 4.3 item 2 & privacy)", () => {
  it("never requests message bodies and shows metadata only without conversation permission", async () => {
    const urls: string[] = [];
    const fetchMock = vi.fn(async (input: RequestInfo | URL) => {
      const url = String(input);
      urls.push(url);
      if (url.startsWith("/api/broka/admin/marketplace/conversations/thread")) return jsonResponse(conversationThreadFixture);
      if (url.startsWith("/api/broka/admin/marketplace/conversations")) return jsonResponse(conversationsListFixture(false));
      return jsonResponse({}, 404);
    });
    vi.stubGlobal("fetch", fetchMock);

    renderWithQuery(<ConversationOversightPanel />);

    expect(await screen.findByText("Nairobi Electronics Hub")).toBeInTheDocument();
    expect(screen.getByTestId("oversight-permission-notice")).toHaveTextContent("Metadata-only view");
    expect(screen.queryByTestId("oversight-audit-notice")).not.toBeInTheDocument();
    expect(screen.getByText("Requires conversation permission")).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /Open thread/ })).not.toBeInTheDocument();
    expect(screen.queryByText("Is this phone still available?")).not.toBeInTheDocument();
    expect(urls.some((u) => u.includes("/conversations/thread"))).toBe(false);
  });

  it("fetches a thread only after explicit click with permission and supports filters and pagination", async () => {
    const urls: string[] = [];
    const total = 65;
    const fetchMock = vi.fn(async (input: RequestInfo | URL) => {
      const url = String(input);
      urls.push(url);
      if (url.includes("/conversations/thread")) return jsonResponse(conversationThreadFixture);
      if (url.includes("/conversations")) {
        const base = conversationsListFixture(true);
        return jsonResponse({ ...base, total });
      }
      return jsonResponse({}, 404);
    });
    vi.stubGlobal("fetch", fetchMock);

    renderWithQuery(<ConversationOversightPanel />);

    expect(await screen.findByTestId("oversight-audit-notice")).toHaveTextContent("immutable audit log");
    expect(urls.some((u) => u.includes("/conversations/thread"))).toBe(false);

    // Pagination before opening a thread.
    expect(screen.getByRole("button", { name: "Previous" })).toBeDisabled();
    fireEvent.click(screen.getByRole("button", { name: "Next threads" }));
    await waitFor(() => expect(urls.some((u) => u.includes("offset=30"))).toBe(true));
    await waitFor(() => expect(screen.getByRole("button", { name: "Previous" })).toBeEnabled());

    // Filters reset offset to 0 and forward store_id and days.
    fireEvent.change(screen.getByLabelText("Filter by store id"), { target: { value: "st-1" } });
    fireEvent.change(screen.getByLabelText("Oversight lookback days"), { target: { value: "7" } });
    fireEvent.click(screen.getByRole("button", { name: "Apply" }));
    await waitFor(() =>
      expect(urls.some((u) => u.includes("store_id=st-1") && u.includes("days=7") && u.includes("offset=0"))).toBe(true),
    );

    // Explicit audited thread open.
    fireEvent.click(await screen.findByRole("button", { name: /Open thread \(audited\)/ }));
    const threadBox = await screen.findByTestId("oversight-thread-messages");
    expect(threadBox).toHaveTextContent("Is this phone still available?");
    expect(threadBox).toHaveTextContent("Yes, it is in stock and sealed.");
    expect(within(threadBox).getByText("AI-assisted")).toBeInTheDocument();
    expect(
      urls.some((u) => u.includes("/conversations/thread") && u.includes("store_id=st-1") && u.includes("buyer_id=buyer-abcdef123456")),
    ).toBe(true);

    fireEvent.click(screen.getByRole("button", { name: /Close thread/ }));
    expect(screen.queryByTestId("oversight-thread-messages")).not.toBeInTheDocument();
  });

  it("renders empty thread metadata state cleanly", async () => {
    vi.stubGlobal("fetch", vi.fn(async () => jsonResponse({ ...conversationsListFixture(false), items: [], total: 0 })));
    renderWithQuery(<ConversationOversightPanel />);
    expect(await screen.findByText("No store-to-buyer threads were active in this lookback window.")).toBeInTheDocument();
  });
});

describe("Unified Communications Centre page tabs & URL sync (spec 4.3)", () => {
  it("switches across all five unified destinations and keeps URL params shareable", async () => {
    vi.stubGlobal("fetch", vi.fn(async (input: RequestInfo | URL) => {
      const url = String(input);
      if (url.includes("/conversations")) return jsonResponse(conversationsListFixture(false));
      return jsonResponse({ items: [], total: 0, unread: 0 });
    }));

    window.history.replaceState({}, "", "/communications?tab=deliveries&channel=web_push");
    renderWithQuery(<CommunicationsPage />);

    expect(screen.getByRole("tab", { name: "Delivery monitoring" })).toHaveAttribute("aria-selected", "true");
    expect(screen.getByTestId("delivery-monitoring-panel-stub")).toBeInTheDocument();

    fireEvent.click(screen.getByRole("tab", { name: "SMS & Email campaigns" }));
    expect(screen.getByTestId("sms-email-campaigns-panel")).toBeInTheDocument();
    expect(window.location.search).toContain("tab=sms-email");

    fireEvent.click(screen.getByRole("button", { name: /Email campaigns/ }));
    expect(screen.getByTestId("notifications-workspace-stub")).toHaveAttribute("data-channel", "email");
    expect(window.location.search).toContain("channel=email");

    fireEvent.click(screen.getByRole("tab", { name: "Customer support & complaints" }));
    expect(screen.getByTestId("complaints-desk-stub")).toBeInTheDocument();
    expect(window.location.search).toContain("tab=support");

    fireEvent.click(screen.getByRole("tab", { name: "Store & buyer oversight" }));
    expect(await screen.findByText("Nairobi Electronics Hub")).toBeInTheDocument();
    expect(window.location.search).toContain("tab=oversight");

    fireEvent.click(screen.getByRole("tab", { name: "Announcements & notices" }));
    expect(window.location.search).not.toContain("tab=");
  });
});
