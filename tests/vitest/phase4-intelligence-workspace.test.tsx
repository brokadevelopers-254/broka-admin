import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import type { ReactNode } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import {
  NullGapLineChart,
  PlatformIntelligenceWorkspace,
} from "@/components/intelligence/platform-intelligence-workspace";
import { useAdminResource } from "@/hooks/use-admin-resource";
import { AdminRequestError } from "@/hooks/use-admin-resource";
import {
  buildIntelligenceWorkspaceFixture,
  intelligenceHistoricalFixture,
  snapshotCaptureFixture,
} from "./fixtures/phase4";

vi.mock("@/hooks/use-admin-resource", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/hooks/use-admin-resource")>();
  return {
    ...actual,
    useAdminResource: vi.fn(),
  };
});

type ResourceOverrides = {
  workspace?: Record<string, unknown>;
  historical?: Record<string, unknown>;
  workspaceError?: unknown;
  historicalError?: unknown;
  workspaceLoading?: boolean;
};

function makeResult(data: unknown, error: unknown = null, isLoading = false) {
  return {
    data: error || isLoading ? undefined : data,
    isLoading,
    isFetching: false,
    isError: Boolean(error),
    error,
    refetch: vi.fn(async () => ({ data })),
  };
}

function renderWorkspace(initialSection = "users", overrides: ResourceOverrides = {}) {
  const calls: Array<{ resource: string; query: string; enabled: boolean | undefined }> = [];
  vi.mocked(useAdminResource).mockImplementation(((resource: string, query?: URLSearchParams, enabled?: boolean) => {
    calls.push({ resource, query: query?.toString() ?? "", enabled });
    if (resource === "intelligenceHistorical") {
      return makeResult(overrides.historical ?? intelligenceHistoricalFixture, overrides.historicalError ?? null);
    }
    return makeResult(
      overrides.workspace ?? buildIntelligenceWorkspaceFixture(false),
      overrides.workspaceError ?? null,
      overrides.workspaceLoading ?? false,
    );
  }) as never);

  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  function Wrapper({ children }: { children: ReactNode }) {
    return <QueryClientProvider client={client}>{children}</QueryClientProvider>;
  }
  const view = render(<PlatformIntelligenceWorkspace initialSection={initialSection} />, { wrapper: Wrapper });
  return { ...view, calls, client };
}

beforeEach(() => {
  window.history.replaceState({}, "", "/intelligence");
});

afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

describe("PlatformIntelligenceWorkspace (spec 4.1 & 4.2)", () => {
  it("renders user metrics with unavailable and unmeasured figures kept distinct from zero", () => {
    renderWorkspace("users");
    const totalCard = screen.getByTestId("intel-metric-total_registered_users");
    expect(within(totalCard).getByText("1,250")).toBeInTheDocument();

    const mauCard = screen.getByTestId("intel-metric-mau");
    expect(within(mauCard).getByText("Unavailable")).toBeInTheDocument();
    expect(within(mauCard).getByText(/No user activity days have been recorded yet/)).toBeInTheDocument();

    const retentionCard = screen.getByTestId("intel-metric-retention_d1_pct");
    expect(within(retentionCard).getByText("No measured figure")).toBeInTheDocument();
    expect(within(retentionCard).queryByText("0")).not.toBeInTheDocument();

    expect(screen.getByText("Not instrumented (never estimated)")).toBeInTheDocument();
    expect(screen.getByText("customer_zeno_turn_latency")).toBeInTheDocument();

    // Window selector re-queries with days=7 and disables workspace when leaving.
    fireEvent.click(screen.getByRole("radio", { name: "7 days" }));
    expect(screen.getByRole("radio", { name: "7 days" })).toHaveAttribute("aria-checked", "true");
  });

  it("passes days=7 in the resource query after changing the window", () => {
    const { calls } = renderWorkspace("users");
    fireEvent.click(screen.getByRole("radio", { name: "7 days" }));
    const workspaceCalls = calls.filter((c) => c.resource === "intelligenceWorkspace");
    expect(workspaceCalls.at(-1)?.query).toBe("days=7");
    // Historical is lazy and disabled while a non-historical section is open.
    expect(workspaceCalls.at(-1)?.enabled).toBe(true);
    expect(calls.filter((c) => c.resource === "intelligenceHistorical").at(-1)?.enabled).toBe(false);
  });

  it("renders commerce rankings and honest marketplace search gaps before analytics exist", () => {
    renderWorkspace("commerce");
    expect(screen.getByText("Nairobi Electronics Hub")).toBeInTheDocument();
    expect(screen.getByText(/Phones:/)).toBeInTheDocument();

    fireEvent.click(screen.getByRole("tab", { name: "C. Marketplace" }));
    expect(screen.getByTestId("search-not-collected")).toHaveTextContent("Search analytics not yet collected");
    expect(screen.getByText("iPhone 13 128GB")).toBeInTheDocument();
    expect(screen.getByText("Organic (not currently featured)")).toBeInTheDocument();
    expect(screen.getByText("Nairobi")).toBeInTheDocument();
  });

  it("renders search trends and zero-result failures once search coverage exists", () => {
    const ws = buildIntelligenceWorkspaceFixture(false);
    ws.by_key.marketplace.search_trends = {
      coverage_started_on: "2026-12-10",
      available: true,
      total_searches: 420,
      previous_searches: 380,
      zero_result_searches: 21,
      zero_result_rate_pct: 5.0,
      top_queries: [{ term: "iphone 13 pro", searches: 64, zero_result_searches: 1, zero_result_rate: 1.56, avg_results: 9.2 }],
      zero_result_queries: [{ term: "ps6 console", searches: 14, zero_result_searches: 14, zero_result_rate: 100, avg_results: 0 }],
      categories: [],
    } as never;
    ws.by_key.marketplace.search_failures = {
      coverage_started_on: "2026-12-10",
      zero_result_rate_pct: 5.0,
      zero_result_searches: 21,
      total_searches: 420,
      top_zero_result_queries: [{ term: "ps6 console", searches: 14, zero_result_searches: 14, zero_result_rate: 100, avg_results: 0 }],
    } as never;
    renderWorkspace("marketplace", { workspace: ws });
    expect(screen.queryByTestId("search-not-collected")).not.toBeInTheDocument();
    expect(screen.getByText("iphone 13 pro")).toBeInTheDocument();
    expect(screen.getAllByText("ps6 console").length).toBeGreaterThan(0);
    expect(screen.getByText("420")).toBeInTheDocument();
  });

  it("withholds revenue and reconciliation without permission and never labels external escrow as BROKA money", () => {
    renderWorkspace("financial", { workspace: buildIntelligenceWorkspaceFixture(false) });
    expect(screen.getByTestId("financial-permission-notice")).toBeInTheDocument();
    expect(screen.queryByText("KES 25,000.00")).not.toBeInTheDocument();
    expect(within(screen.getByTestId("intel-metric-recognised_revenue_minor")).getByText("Unavailable")).toBeInTheDocument();

    const warning = screen.getByTestId("external-escrow-warning");
    expect(warning).toHaveTextContent("NOT BROKA funds or revenue");
    expect(warning).toHaveTextContent("NEVER BROKA revenue");
    expect(screen.getByText("270,000 KES")).toBeInTheDocument();

    // Actual (USD invoice-backed) and estimated (KES usage-priced) stay separate.
    expect(within(screen.getByTestId("intel-metric-actual_operating_expenditure_minor")).getByText("USD 4,800.00")).toBeInTheDocument();
    expect(within(screen.getByTestId("intel-metric-estimated_operating_expenditure_minor")).getByText("KES 1,500.00")).toBeInTheDocument();
  });

  it("shows recognised revenue and trial balance when can_view_financial_records is true", () => {
    renderWorkspace("financial", { workspace: buildIntelligenceWorkspaceFixture(true) });
    expect(screen.queryByTestId("financial-permission-notice")).not.toBeInTheDocument();
    expect(within(screen.getByTestId("intel-metric-recognised_revenue_minor")).getByText("KES 25,000.00")).toBeInTheDocument();
    expect(screen.getByText("Canonical ledger trial balance.")).toBeInTheDocument();
  });

  it("renders Zeno uninstrumented customer latency explicitly and operational multi-worker provenance", () => {
    renderWorkspace("zeno");
    expect(screen.getByTestId("customer-zeno-latency-unavailable")).toHaveTextContent("Customer Zeno latency: not instrumented");
    expect(screen.getByText(/Unpriced AI usage events:/).textContent).toContain("23");
    expect(screen.getByText(/Engaged customers:/).textContent).toContain("70");

    fireEvent.click(screen.getByRole("tab", { name: "F. Operational" }));
    expect(screen.getByText("Multi-worker durability")).toBeInTheDocument();
    expect(screen.getByRole("link", { name: /Open integration probes/ })).toHaveAttribute("href", "/service-health");
    expect(within(screen.getByTestId("intel-metric-api_availability")).getByText("99.91%")).toBeInTheDocument();
  });

  it("shows historical coverage boundaries, null gaps, and captures today's snapshot", async () => {
    const fetchMock = vi.fn(async () =>
      new Response(JSON.stringify(snapshotCaptureFixture), { status: 200 }),
    );
    vi.stubGlobal("fetch", fetchMock);

    renderWorkspace("historical");
    expect(screen.getByText("2026-12-23")).toBeInTheDocument();
    expect(screen.getByText("not started (no records yet)")).toBeInTheDocument();

    // Only the 3 measured days are plotted; the 4 pre-coverage nulls are gaps.
    const figure = screen.getByTestId("chart-listing-availability-primary-series");
    expect(figure.querySelectorAll("circle")).toHaveLength(3);
    expect(figure.querySelector("path")?.getAttribute("d")?.match(/M/g)).toHaveLength(1); // one continuous segment, no pre-coverage zeros
    expect(figure.textContent).toContain("Measured points: 3 of 7 days");

    fireEvent.click(screen.getByRole("button", { name: /Capture today's snapshot/ }));
    expect(await screen.findByRole("status")).toHaveTextContent(
      "Snapshot captured for 2026-12-25: 540 available listings, 42 active stores, 1250 users.",
    );
    expect(fetchMock).toHaveBeenCalledWith(
      "/api/broka/admin/intelligence/snapshots/capture",
      expect.objectContaining({ method: "POST" }),
    );
  });

  it("reports a clear permission message when snapshot capture returns 403", async () => {
    vi.stubGlobal("fetch", vi.fn(async () =>
      new Response(JSON.stringify({ message: "Forbidden", code: "forbidden" }), { status: 403 }),
    ));
    renderWorkspace("historical");
    fireEvent.click(screen.getByRole("button", { name: /Capture today's snapshot/ }));
    await waitFor(() => expect(screen.getByRole("alert")).toHaveTextContent("can_manage_users"));
  });

  it("surfaces endpoint-missing and error/retry states accurately", () => {
    const missing = renderWorkspace("users", { workspaceError: new AdminRequestError("Not found", 404, "not_found") });
    expect(screen.getByText(/Platform intelligence needs the upgraded BROKA API/)).toBeInTheDocument();
    missing.unmount();

    const err = new Error("upstream exploded");
    renderWorkspace("users", { workspaceError: err });
    expect(screen.getByText("upstream exploded")).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Retry" }));
    expect(useAdminResource).toHaveBeenCalled();
  });
});

describe("NullGapLineChart honesty rules (spec 4.2: never invent historical values)", () => {
  it("breaks the line on interior nulls instead of dropping to zero", () => {
    const { container } = render(
      <NullGapLineChart
        label="Interior gap"
        points={[
          { date: "2026-12-23", value: 10 },
          { date: "2026-12-24", value: null },
          { date: "2026-12-25", value: 14 },
        ]}
      />,
    );
    const d = container.querySelector("path")?.getAttribute("d") ?? "";
    // Two separate subpaths (two M commands) for two disconnected measured runs.
    expect(d.match(/M/g)).toHaveLength(2);
    expect(container.querySelectorAll("circle")).toHaveLength(2);
    expect(screen.getByText(/Measured points: 2 of 3 days/)).toBeInTheDocument();
  });

  it("renders an explicit empty measurement notice when no values exist", () => {
    render(<NullGapLineChart label="Empty series" points={[{ date: "2026-12-25", value: null }]} />);
    expect(screen.getByText(/No measured values in this window yet/)).toBeInTheDocument();
  });
});
