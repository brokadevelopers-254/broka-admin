// @vitest-environment jsdom
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import type { ReactNode } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { AlertCenter } from "@/components/dashboard/alert-center";
import { phase4AlertFixture } from "./fixtures/phase4";

const authRefetch = vi.fn();

vi.mock("@/hooks/use-admin-resource", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/hooks/use-admin-resource")>();
  return {
    ...actual,
    useAdminResource: (resource: string, ...rest: unknown[]) => {
      if (resource === "adminAuthStatus") {
        return { data: { user_id: "admin-42" }, isLoading: false, isFetching: false, isError: false, error: null, refetch: authRefetch };
      }
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      return (actual.useAdminResource as any)(resource, ...rest);
    },
  };
});

type MutableAlert = Record<string, unknown> & { id: number; status: string; assigned_to?: string | null };

const state = {
  items: [] as MutableAlert[],
  listUrls: [] as string[],
  posts: [] as Array<{ url: string; body: unknown; idempotency: string | null }>,
  evaluateForbidden: false,
};

function cloneFixture(): MutableAlert {
  return JSON.parse(JSON.stringify(phase4AlertFixture)) as MutableAlert;
}

function setup(extraItems: MutableAlert[] = []) {
  state.items = [cloneFixture(), ...extraItems];
  state.listUrls = [];
  state.posts = [];
  state.evaluateForbidden = false;

  vi.stubGlobal("EventSource", class {
    onopen: (() => void) | null = null;
    onerror: (() => void) | null = null;
    addEventListener() {}
    close() {}
  } as unknown as typeof EventSource);

  vi.stubGlobal("fetch", vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
    const url = String(input);
    const method = init?.method ?? "GET";

    if (method === "GET" && url.startsWith("/api/broka/admin/alerts?")) {
      state.listUrls.push(url);
      const q = new URLSearchParams(url.split("?")[1] ?? "");
      const status = q.get("status") || "open";
      const assigned = q.get("assigned_to");
      const source = q.get("source");
      let rows = state.items.filter((a) => (status === "all" ? true : a.status === status));
      if (assigned === "unassigned") rows = rows.filter((a) => !a.assigned_to);
      else if (assigned) rows = rows.filter((a) => a.assigned_to === assigned);
      if (source) rows = rows.filter((a) => a.source === source);
      return new Response(JSON.stringify({ items: rows, total: rows.length, unread: rows.filter((r) => r.status === "open").length }), { status: 200 });
    }

    if (method === "POST") {
      const rawBody = typeof init?.body === "string" ? JSON.parse(init.body) : undefined;
      const idempotency = new Headers(init?.headers).get("X-Idempotency-Key");
      state.posts.push({ url, body: rawBody, idempotency });

      if (url.endsWith("/api/broka/admin/alerts/evaluate")) {
        if (state.evaluateForbidden) {
          return new Response(JSON.stringify({ message: "Permission denied", code: "forbidden" }), { status: 403 });
        }
        return new Response(JSON.stringify({
          trigger: "manual",
          evaluated_at: "2026-12-25T12:00:00Z",
          rules_checked: 10,
          raised_or_updated: [7],
          auto_resolved: 2,
          skipped_no_data: ["ops_redis_outage"],
          hysteresis: [],
          redis_reachable: true,
          rules: [{ key: "ops_api_failures", dedup_key: "ops_api_failures", state: "firing" }],
        }), { status: 200 });
      }

      const idMatch = /\/admin\/alerts\/(\d+)\/(assign|resolve|acknowledge)$/.exec(url);
      if (idMatch) {
        const id = Number(idMatch[1]);
        const action = idMatch[2];
        const row = state.items.find((r) => r.id === id);
        if (row) {
          if (action === "assign") {
            row.assigned_to = (rawBody as { assignee_id?: string | null })?.assignee_id ?? null;
            row.assigned_to_name = row.assigned_to === "admin-42" ? "Alice Admin" : null;
          } else if (action === "resolve") {
            row.status = "resolved";
            row.resolution_notes = (rawBody as { notes?: string })?.notes ?? null;
            row.resolved_at = "2026-12-25T12:05:00Z";
          } else if (action === "acknowledge") {
            row.status = "acknowledged";
            row.acknowledged_by = "admin-42";
          }
          return new Response(JSON.stringify(row), { status: 200 });
        }
      }
    }

    return new Response(JSON.stringify({ items: [], total: 0 }), { status: 200 });
  }));

  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  function Wrapper({ children }: { children: ReactNode }) {
    return <QueryClientProvider client={client}>{children}</QueryClientProvider>;
  }
  return render(<AlertCenter />, { wrapper: Wrapper });
}

beforeEach(() => {
  window.history.replaceState({}, "", "/alerts");
});

afterEach(() => {
  vi.unstubAllGlobals();
});

describe("Alert Center Phase 4 oversight & alerting workflow (spec 4.6)", () => {
  it("renders severity, source, first/last detected, occurrence count, escalation and legacy compatibility", async () => {
    const legacy = {
      id: 99, kind: "manual_note", severity: "low", title: "Legacy manual alert", body: null, href: null,
      status: "resolved", created_at: "2026-12-01T00:00:00Z", resolved_at: "2026-12-02T00:00:00Z",
      resolution_notes: "Resolved before Phase 4 fields existed.",
    };
    setup([legacy as MutableAlert]);
    await screen.findByText("Repeated API 5xx failures");
    // Change status filter to "all" so both rows show.
    fireEvent.change(screen.getByRole("combobox", { name: /^Status/ }), { target: { value: "all" } });

    const card = (await screen.findByText("Repeated API 5xx failures")).closest("article") as HTMLElement;
    expect(within(card).getByText("6 occurrences")).toBeInTheDocument();
    expect(within(card).getByText("Escalated")).toBeInTheDocument();
    expect(within(card).getByText("alert_evaluator")).toBeInTheDocument();
    expect(within(card).getByText("Unassigned")).toBeInTheDocument();
    expect(within(card).getByText(/^First detected:/)).toBeInTheDocument();
    expect(within(card).getByText(/^Last detected:/)).toBeInTheDocument();
    expect(within(card).getByText("Not acknowledged")).toBeInTheDocument();

    expect(await screen.findByText("Legacy manual alert")).toBeInTheDocument();
    const legacyCard = screen.getByText("Legacy manual alert").closest("article") as HTMLElement;
    expect(within(legacyCard).getByText("manual")).toBeInTheDocument();
    expect(within(legacyCard).queryByText(/occurrences/)).not.toBeInTheDocument();
    expect(legacyCard).toHaveTextContent("Resolution notes: Resolved before Phase 4 fields existed.");
  });

  it("resolves an alert with audited resolution notes via the proxy body", async () => {
    setup();
    const card = (await screen.findByText("Repeated API 5xx failures")).closest("article") as HTMLElement;
    fireEvent.click(within(card).getByRole("button", { name: "Resolve" }));

    const notes = screen.getByLabelText("Resolution notes for Repeated API 5xx failures");
    fireEvent.change(notes, { target: { value: "  Restarted notification workers; backlog drained.  " } });
    fireEvent.click(screen.getByRole("button", { name: "Confirm resolve" }));

    await waitFor(() => {
      const resolvePost = state.posts.find((p) => p.url.endsWith("/admin/alerts/7/resolve"));
      expect(resolvePost?.body).toEqual({ notes: "Restarted notification workers; backlog drained." });
    });

    // Default status filter is "open": resolving removes it from the open view and clears the card after cache invalidation.
    await waitFor(() => expect(screen.queryByText("Repeated API 5xx failures")).not.toBeInTheDocument());
  });

  it("assigns to the current administrator, unassigns, and filters by assigned/source query params", async () => {
    setup();
    const card = (await screen.findByText("Repeated API 5xx failures")).closest("article") as HTMLElement;
    fireEvent.click(within(card).getByRole("button", { name: /Assign to me/ }));

    await waitFor(() => {
      const assignPost = state.posts.find((p) => p.url.endsWith("/admin/alerts/7/assign"));
      expect(assignPost?.body).toEqual({ assignee_id: "admin-42" });
    });
    expect(await within(card).findByText("Alice Admin")).toBeInTheDocument();

    fireEvent.click(within(card).getByRole("button", { name: "Unassign from me" }));
    await waitFor(() => {
      const lastAssign = [...state.posts].reverse().find((p) => p.url.endsWith("/admin/alerts/7/assign"));
      expect(lastAssign?.body).toEqual({ assignee_id: null });
    });

    const assignedSelect = screen.getByLabelText("Assigned administrator filter");
    fireEvent.change(assignedSelect, { target: { value: "me" } });
    await waitFor(() => expect(state.listUrls.some((u) => u.includes("assigned_to=admin-42"))).toBe(true));

    fireEvent.change(assignedSelect, { target: { value: "unassigned" } });
    await waitFor(() => expect(state.listUrls.some((u) => u.includes("assigned_to=unassigned"))).toBe(true));

    fireEvent.change(screen.getByRole("combobox", { name: /^Source/ }), { target: { value: "alert_evaluator" } });
    await waitFor(() => expect(state.listUrls.some((u) => u.includes("source=alert_evaluator"))).toBe(true));
  });

  it("runs manual operational alert evaluation and reports dedup/auto-resolve summary or 403 reason", async () => {
    setup();
    await screen.findByText("Repeated API 5xx failures");

    fireEvent.click(screen.getByRole("button", { name: "Run alert checks now" }));
    const statusBox = await screen.findByRole("status");
    expect(statusBox).toHaveTextContent("Operational alert checks completed (10 rules evaluated).");
    expect(statusBox).toHaveTextContent("1 alert raised or updated (deduplicated), 2 auto-resolved back to normal, 1 skipped for insufficient telemetry");
    expect(state.posts.some((p) => p.url.endsWith("/admin/alerts/evaluate") && JSON.stringify(p.body) === "{}")).toBe(true);

    state.evaluateForbidden = true;
    fireEvent.click(screen.getByRole("button", { name: "Run alert checks now" }));
    await waitFor(() => expect(screen.getByRole("alert")).toHaveTextContent("can_manage_users"));
  });

  it("acknowledges an open alert with an idempotency key", async () => {
    setup();
    const card = (await screen.findByText("Repeated API 5xx failures")).closest("article") as HTMLElement;
    fireEvent.click(within(card).getByRole("button", { name: "Acknowledge" }));
    await waitFor(() => {
      const ack = state.posts.find((p) => p.url.endsWith("/admin/alerts/7/acknowledge"));
      expect(ack).toBeTruthy();
      expect(ack?.idempotency).toBeTruthy();
    });
  });
});
