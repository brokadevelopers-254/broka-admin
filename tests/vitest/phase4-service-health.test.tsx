import { fireEvent, render, screen, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import ServiceHealthPage from "@/app/(dashboard)/service-health/page";
import { AdminRequestError, useAdminResource } from "@/hooks/use-admin-resource";
import { integrationHealthFixture, operationsJobsFixture } from "./fixtures/phase4";

vi.mock("@/hooks/use-admin-resource", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/hooks/use-admin-resource")>();
  return {
    ...actual,
    useAdminResource: vi.fn(),
  };
});

vi.mock("@/components/dashboard/resource-workspace", () => ({
  ResourceWorkspace: () => <div data-testid="service-health-snapshot-workspace">Legacy snapshot workspace</div>,
}));

type PanelState = {
  healthError?: unknown;
  jobsError?: unknown;
};

function mockResources(state: PanelState = {}) {
  const calls: Array<{ resource: string; query: string }> = [];
  const healthRefetch = vi.fn();
  const jobsRefetch = vi.fn();

  vi.mocked(useAdminResource).mockImplementation(((resource: string, query?: URLSearchParams) => {
    calls.push({ resource, query: query?.toString() ?? "" });
    if (resource === "integrationHealth") {
      return {
        data: state.healthError ? undefined : integrationHealthFixture,
        isLoading: false,
        isFetching: false,
        isError: Boolean(state.healthError),
        error: state.healthError ?? null,
        refetch: healthRefetch,
      };
    }
    return {
      data: state.jobsError ? undefined : operationsJobsFixture,
      isLoading: false,
      isFetching: false,
      isError: Boolean(state.jobsError),
      error: state.jobsError ?? null,
      refetch: jobsRefetch,
    };
  }) as never);

  return { calls, healthRefetch, jobsRefetch };
}

beforeEach(() => {
  window.history.replaceState({}, "", "/service-health");
});

afterEach(() => {
  vi.restoreAllMocks();
});

describe("Service health & integrations workspace (spec 4.5)", () => {
  it("renders real probe results grouped by provider with health summary counts", () => {
    mockResources();
    render(<ServiceHealthPage />);

    expect(screen.getByTestId("probe-database")).toHaveTextContent("SELECT 1 succeeded.");
    expect(screen.getByTestId("probe-database")).toHaveTextContent("1.4 ms");
    expect(screen.getByTestId("probe-sms")).toHaveTextContent("unconfigured");
    expect(screen.getByTestId("probe-sms")).toHaveTextContent("ConsoleSMS fallback active");
    expect(screen.getByTestId("probe-email")).toHaveTextContent("degraded");
    expect(screen.getByTestId("probe-ai_gemini")).toHaveTextContent("unavailable");
    expect(screen.getByTestId("probe-ai_gemini")).toHaveTextContent("TimeoutError");

    expect(screen.getByRole("heading", { name: "Database connectivity" })).toBeInTheDocument();
    expect(screen.getByRole("heading", { name: "Zeno AI providers" })).toBeInTheDocument();
    expect(screen.getByRole("heading", { name: "SMS providers" })).toBeInTheDocument();

    const summary = screen.getByRole("region", { name: "Integration probe summary" });
    expect(within(summary).getByText("Healthy").parentElement).toHaveTextContent("6");
    expect(within(summary).getByText("Degraded").parentElement).toHaveTextContent("1");
    expect(within(summary).getByText("Unavailable").parentElement).toHaveTextContent("1");
    expect(within(summary).getByText("Unconfigured").parentElement).toHaveTextContent("2");

    expect(screen.getByText("No SMS, email, push or AI inference request is sent by these checks.")).toBeInTheDocument();
  });

  it("requests fresh=true on live health check and calls refetch on a subsequent run", () => {
    const { calls, healthRefetch } = mockResources();
    render(<ServiceHealthPage />);

    const liveBtn = screen.getByRole("button", { name: "Run live health checks now" });
    fireEvent.click(liveBtn);
    expect(calls.filter((c) => c.resource === "integrationHealth").at(-1)?.query).toBe("fresh=true");

    // Second run sees forceFresh already true and triggers refetch().
    fireEvent.click(liveBtn);
    expect(healthRefetch).toHaveBeenCalled();
  });

  it("distinguishes missing backend endpoints from real probe failures", () => {
    mockResources({ healthError: new AdminRequestError("Not Found", 404, "path_not_allowlisted") });
    const first = render(<ServiceHealthPage />);
    expect(screen.getByText(/Integration health probes need the upgraded BROKA API/)).toBeInTheDocument();
    first.unmount();

    const { healthRefetch } = mockResources({ healthError: new AdminRequestError("Provider timed out", 502, "bad_gateway") });
    render(<ServiceHealthPage />);
    expect(screen.getByText("Provider timed out")).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Retry" }));
    expect(healthRefetch).toHaveBeenCalled();
  });

  it("opens background jobs tab with ARQ backlog, loop health, window task failures and payment jobs", () => {
    const { calls } = mockResources();
    render(<ServiceHealthPage />);

    fireEvent.click(screen.getByRole("tab", { name: "Background jobs & workers" }));
    expect(window.location.search).toContain("tab=jobs");

    const arqPanel = screen.getByRole("region", { name: "ARQ Redis queue backlog" });
    expect(within(arqPanel).getByText("Queue backlog (arq:queue)").parentElement).toHaveTextContent("7");
    expect(within(arqPanel).getByText("Redis latency").parentElement).toHaveTextContent("0.9 ms");

    expect(screen.getByText("Notification delivery sweeper")).toBeInTheDocument();
    expect(screen.getByText("Periodic maintenance")).toBeInTheDocument();
    expect(screen.getAllByText("session_cleanup").length).toBeGreaterThan(0);
    expect(screen.getByText("TimeoutError")).toBeInTheDocument();
    expect(screen.getByText(/window_failures sums durable ops_samples counters/)).toBeInTheDocument();

    // Payment and notification worker panels render real metrics and honest unavailable states.
    expect(screen.getByText("Pending payment attempts")).toBeInTheDocument();
    expect(screen.getByText("Settlement lag").parentElement).toHaveTextContent("Unavailable");
    expect(screen.getByText("Push send failures")).toBeInTheDocument();

    // In-process queues are labelled as in-process (not Redis ARQ).
    expect(screen.getByText(/process memory queues, not Redis ARQ/)).toBeInTheDocument();

    // Window switch re-queries with window_hours=72.
    fireEvent.click(screen.getByRole("radio", { name: "72 hours" }));
    expect(calls.filter((c) => c.resource === "operationsJobs").at(-1)?.query).toBe("window_hours=72");
  });

  it("hydrates ?tab=jobs from the URL and supports the snapshot tab", () => {
    window.history.replaceState({}, "", "/service-health?tab=jobs");
    mockResources();
    render(<ServiceHealthPage />);

    expect(screen.getByRole("tab", { name: "Background jobs & workers" })).toHaveAttribute("aria-selected", "true");
    expect(screen.getByRole("region", { name: "ARQ Redis queue backlog" })).toBeInTheDocument();

    fireEvent.click(screen.getByRole("tab", { name: "Service health snapshot" }));
    expect(screen.getByTestId("service-health-snapshot-workspace")).toBeInTheDocument();
    expect(window.location.search).toContain("tab=snapshot");

    fireEvent.click(screen.getByRole("tab", { name: "Live integration probes" }));
    expect(window.location.search).not.toContain("tab=");
    expect(screen.getByTestId("probe-database")).toBeInTheDocument();
  });

  it("shows background jobs error state with working retry", () => {
    const { jobsRefetch } = mockResources({ jobsError: new Error("ops_samples read failed") });
    window.history.replaceState({}, "", "/service-health?tab=jobs");
    render(<ServiceHealthPage />);
    expect(screen.getByText("ops_samples read failed")).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Retry" }));
    expect(jobsRefetch).toHaveBeenCalled();
  });
});
