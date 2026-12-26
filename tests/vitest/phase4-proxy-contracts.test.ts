// @vitest-environment node
import { beforeEach, describe, expect, it, vi } from "vitest";

const state = vi.hoisted(() => ({
  accessToken: "access-token" as string | undefined,
  upstreamResponse: null as Response | null,
  fetchCalls: [] as Array<{ path: string; method?: string; headers?: Record<string, string>; body?: string }>,
}));

vi.mock("next/headers", () => ({
  cookies: async () => ({
    get: (name: string) => {
      if (name === "broka_admin_access" && state.accessToken) return { value: state.accessToken };
      return undefined;
    },
  }),
}));

vi.mock("@/lib/api/client", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/lib/api/client")>();
  return {
    ...actual,
    upstreamFetch: vi.fn(async (path: string, init: RequestInit = {}, token?: string) => {
      void token;
      state.fetchCalls.push({
        path,
        method: init.method,
        headers: (init.headers as Record<string, string>) ?? {},
        body: typeof init.body === "string" ? init.body : undefined,
      });
      return state.upstreamResponse ?? new Response("{}", { status: 200 });
    }),
  };
});

import { isSafeAdminPath, resourceForPath } from "@/lib/api/admin";
import { AlertSchema, parseAdminResource } from "@/lib/api/schemas";
import { GET, POST } from "@/app/api/broka/[...path]/route";
import {
  buildIntelligenceWorkspaceFixture,
  conversationThreadFixture,
  conversationsListFixture,
  deliverySummaryFixture,
  integrationHealthFixture,
  intelligenceHistoricalFixture,
  operationsJobsFixture,
  phase4AlertFixture,
  snapshotCaptureFixture,
} from "./fixtures/phase4";

function context(...segments: string[]) {
  return { params: Promise.resolve({ path: segments }) };
}

function postRequest(path: string, body?: unknown, withIdempotency = false) {
  const headers: Record<string, string> = { origin: "http://localhost" };
  if (body !== undefined) headers["content-type"] = "application/json";
  if (withIdempotency) headers["x-idempotency-key"] = "phase4-test-key-123456";
  return new Request(`http://localhost/api/broka/${path}`, {
    method: "POST",
    headers,
    body: body === undefined ? undefined : JSON.stringify(body),
  });
}

function okJson(payload: unknown, status = 200) {
  return new Response(JSON.stringify(payload), { status, headers: { "content-type": "application/json" } });
}

describe("Phase 4 schemas and endpoint allowlisting", () => {
  it("allowlists all seven new static GET endpoints and maps them to registered schemas", () => {
    const expected: Record<string, string> = {
      "admin/intelligence/workspace": "intelligenceWorkspace",
      "admin/intelligence/historical": "intelligenceHistorical",
      "admin/health/integrations": "integrationHealth",
      "admin/operations/jobs": "operationsJobs",
      "admin/delivery/summary": "deliverySummary",
      "admin/marketplace/conversations": "marketplaceConversations",
      "admin/marketplace/conversations/thread": "marketplaceConversationThread",
    };
    for (const [path, resource] of Object.entries(expected)) {
      expect(isSafeAdminPath(path), path).toBe(true);
      expect(resourceForPath(path), path).toBe(resource);
    }
    // Unrelated paths under these prefixes stay refused.
    expect(isSafeAdminPath("admin/delivery/delete")).toBe(false);
    expect(isSafeAdminPath("admin/intelligence/workspace/export")).toBe(false);
  });

  it("validates full Phase 4 fixtures and tolerates pre-Phase-4 alert payloads", () => {
    expect(parseAdminResource("intelligenceWorkspace", buildIntelligenceWorkspaceFixture(false)).can_view_financial_records).toBe(false);
    expect(parseAdminResource("intelligenceWorkspace", buildIntelligenceWorkspaceFixture(true)).by_key.financial.can_view_financial_records).toBe(true);
    expect(parseAdminResource("intelligenceHistorical", intelligenceHistoricalFixture).series).toHaveLength(2);
    expect(parseAdminResource("integrationHealth", integrationHealthFixture).probes).toHaveLength(10);
    expect(parseAdminResource("operationsJobs", operationsJobsFixture).arq.backlog).toBe(7);
    expect(parseAdminResource("deliverySummary", deliverySummaryFixture).channels.sms.provider_accepted_rows).toBe(120);
    expect(parseAdminResource("marketplaceConversations", conversationsListFixture(true)).can_view_messages).toBe(true);
    expect(parseAdminResource("marketplaceConversationThread", conversationThreadFixture).messages).toHaveLength(2);

    // Backward compatible with alerts saved without Phase 4 columns in fixtures.
    const legacyAlert = {
      id: 1, kind: "k", severity: "high", title: "t", body: null, href: null,
      status: "open", created_at: "2026-12-01T00:00:00Z",
    };
    expect(AlertSchema.parse(legacyAlert).id).toBe(1);
    expect(AlertSchema.parse(phase4AlertFixture).occurrence_count).toBe(6);
    expect(() => AlertSchema.parse({ ...phase4AlertFixture, occurrence_count: "six" })).toThrow();
  });

  it("rejects payloads that violate required Phase 4 structure", () => {
    expect(() => parseAdminResource("deliverySummary", { ...deliverySummaryFixture, channels: {} })).toThrow();
    expect(() => parseAdminResource("marketplaceConversations", { ...conversationsListFixture(true), items: [{ store_id: 1 }] })).toThrow();
    expect(() => parseAdminResource("integrationHealth", { ...integrationHealthFixture, probes: [{ key: "x" }] })).toThrow();
  });
});

describe("Phase 4 proxy GET and POST handlers", () => {
  beforeEach(() => {
    state.accessToken = "access-token";
    state.fetchCalls = [];
    state.upstreamResponse = null;
  });

  it("proxies each new GET endpoint with query params forwarded and response validated", async () => {
    const cases: Array<{ segments: string[]; query: string; fixture: unknown; expectPathPart: string }> = [
      { segments: ["admin", "intelligence", "workspace"], query: "?days=7", fixture: buildIntelligenceWorkspaceFixture(true), expectPathPart: "/admin/intelligence/workspace?days=7" },
      { segments: ["admin", "intelligence", "historical"], query: "?days=30", fixture: intelligenceHistoricalFixture, expectPathPart: "/admin/intelligence/historical?days=30" },
      { segments: ["admin", "health", "integrations"], query: "?fresh=true", fixture: integrationHealthFixture, expectPathPart: "/admin/health/integrations?fresh=true" },
      { segments: ["admin", "operations", "jobs"], query: "?window_hours=24", fixture: operationsJobsFixture, expectPathPart: "/admin/operations/jobs?window_hours=24" },
      { segments: ["admin", "delivery", "summary"], query: "?days=7", fixture: deliverySummaryFixture, expectPathPart: "/admin/delivery/summary?days=7" },
      { segments: ["admin", "marketplace", "conversations"], query: "?store_id=st-1&limit=10", fixture: conversationsListFixture(false), expectPathPart: "/admin/marketplace/conversations?store_id=st-1&limit=10" },
      { segments: ["admin", "marketplace", "conversations", "thread"], query: "?store_id=st-1&buyer_id=buyer-abcdef123456", fixture: conversationThreadFixture, expectPathPart: "/admin/marketplace/conversations/thread?store_id=st-1&buyer_id=buyer-abcdef123456" },
    ];
    for (const item of cases) {
      state.fetchCalls = [];
      state.upstreamResponse = okJson(item.fixture);
      const request = new Request(`http://localhost/api/broka/${item.segments.join("/")}${item.query}`);
      const response = await GET(request, context(...item.segments));
      expect(response.status, item.segments.join("/")).toBe(200);
      const body = await response.json();
      expect(body).toBeTruthy();
      expect(state.fetchCalls).toHaveLength(1);
      expect(state.fetchCalls[0]?.path).toBe(item.expectPathPart);
    }
  });

  it("returns 502 contract_validation_failed when an upstream Phase 4 GET breaks its schema", async () => {
    state.upstreamResponse = okJson({ broken: true });
    const response = await GET(
      new Request("http://localhost/api/broka/admin/delivery/summary"),
      context("admin", "delivery", "summary"),
    );
    expect(response.status).toBe(502);
    expect(await response.json()).toMatchObject({ code: "contract_validation_failed" });
  });

  it("resolves alerts with optional notes and no required idempotency header", async () => {
    state.upstreamResponse = okJson({ ...phase4AlertFixture, status: "resolved", resolution_notes: "Worker restarted; backlog drained" });
    const response = await POST(
      postRequest("admin/alerts/7/resolve", { notes: "Worker restarted; backlog drained", reason: "Incident handled" }),
      context("admin", "alerts", "7", "resolve"),
    );
    expect(response.status).toBe(200);
    expect(await response.json()).toMatchObject({ status: "resolved", resolution_notes: "Worker restarted; backlog drained" });
    expect(state.fetchCalls).toHaveLength(1);
    expect(state.fetchCalls[0]?.path).toBe("/admin/alerts/7/resolve");
    expect(JSON.parse(state.fetchCalls[0]?.body ?? "{}")).toEqual({ notes: "Worker restarted; backlog drained", reason: "Incident handled" });
    expect(state.fetchCalls[0]?.headers?.["Content-Type"]).toBe("application/json");
    expect(state.fetchCalls[0]?.headers?.["X-Idempotency-Key"]).toBeUndefined();
  });

  it("rejects resolve notes longer than 2000 chars or unknown fields before calling upstream", async () => {
    const longNotes = await POST(
      postRequest("admin/alerts/7/resolve", { notes: "x".repeat(2001) }),
      context("admin", "alerts", "7", "resolve"),
    );
    expect(longNotes.status).toBe(422);
    const unknownField = await POST(
      postRequest("admin/alerts/7/resolve", { assign_to: "someone" }),
      context("admin", "alerts", "7", "resolve"),
    );
    expect(unknownField.status).toBe(422);
    expect(state.fetchCalls).toHaveLength(0);
  });

  it("proxies alert assignment (and unassignment) with strict assignee schema", async () => {
    state.upstreamResponse = okJson({ ...phase4AlertFixture, assigned_to: "admin-9", assigned_to_name: "Jane" });
    const assigned = await POST(postRequest("admin/alerts/7/assign", { assignee_id: "admin-9" }), context("admin", "alerts", "7", "assign"));
    expect(assigned.status).toBe(200);
    expect(JSON.parse(state.fetchCalls[0]?.body ?? "{}")).toEqual({ assignee_id: "admin-9" });

    state.upstreamResponse = okJson({ ...phase4AlertFixture, assigned_to: null });
    const unassigned = await POST(postRequest("admin/alerts/7/assign", { assignee_id: null }), context("admin", "alerts", "7", "assign"));
    expect(unassigned.status).toBe(200);
    expect(JSON.parse(state.fetchCalls[1]?.body ?? "{}")).toEqual({ assignee_id: null });

    const invalid = await POST(postRequest("admin/alerts/7/assign", { assignee_id: 42 }), context("admin", "alerts", "7", "assign"));
    expect(invalid.status).toBe(422);
    expect(state.fetchCalls).toHaveLength(2);
  });

  it("proxies manual alert evaluation and snapshot capture with validated responses", async () => {
    const evalSummary = {
      trigger: "manual", evaluated_at: "2026-12-25T11:00:00Z", rules_checked: 10,
      raised_or_updated: [7], auto_resolved: 2, skipped_no_data: ["ops_redis_outage"], hysteresis: [],
      redis_reachable: true, rules: [{ key: "ops_api_failures", dedup_key: "ops_api_failures", state: "firing" }],
    };
    state.upstreamResponse = okJson(evalSummary);
    const evalRes = await POST(postRequest("admin/alerts/evaluate"), context("admin", "alerts", "evaluate"));
    expect(evalRes.status).toBe(200);
    expect(await evalRes.json()).toMatchObject({ rules_checked: 10, auto_resolved: 2 });

    state.upstreamResponse = okJson(snapshotCaptureFixture);
    const snapRes = await POST(postRequest("admin/intelligence/snapshots/capture"), context("admin", "intelligence", "snapshots", "capture"));
    expect(snapRes.status).toBe(200);
    expect(await snapRes.json()).toMatchObject({ snapshot_date: "2026-12-25", available_listings: 540 });

    // Non-allowlisted mutations remain refused.
    const bad = await POST(postRequest("admin/delivery/summary", {}), context("admin", "delivery", "summary"));
    expect(bad.status).toBe(404);
  });
});
