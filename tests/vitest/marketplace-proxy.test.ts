// @vitest-environment node
import { beforeEach, describe, expect, it, vi } from "vitest";

const state = vi.hoisted(() => ({
  accessToken: "access-token" as string | undefined,
  upstreamResponse: null as Response | null,
  upstreamCalls: [] as Array<{ path: string; method?: string; headers?: HeadersInit; body?: BodyInit | null; token?: string }>,
}));

vi.mock("next/headers", () => ({
  cookies: async () => ({
    get: (name: string) => (name === "broka_admin_access" && state.accessToken ? { value: state.accessToken } : undefined),
  }),
}));

vi.mock("@/lib/api/client", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/lib/api/client")>();
  return {
    ...actual,
    upstreamFetch: vi.fn(async (path: string, init: RequestInit = {}, token?: string) => {
      state.upstreamCalls.push({ path, method: init.method, headers: init.headers, body: init.body ?? null, token });
      return state.upstreamResponse ?? new Response("{}", { status: 200 });
    }),
    refreshAccessToken: vi.fn(),
  };
});

import { isSafeAdminPath, resourceForPath } from "@/lib/api/admin";
import { GET, PATCH, POST } from "@/app/api/broka/[...path]/route";
import fixtures from "./fixtures/marketplace-contracts.json";

const KEY = "idem-phase2-key-0001";

function context(...segments: string[]) {
  return { params: Promise.resolve({ path: segments }) };
}

function req(method: string, segments: string[], body?: unknown, options: { key?: string | null; origin?: string | null; query?: string } = {}) {
  const headers: Record<string, string> = {};
  if (options.origin !== null) headers.origin = options.origin ?? "http://localhost";
  if (options.key !== null) headers["X-Idempotency-Key"] = options.key ?? KEY;
  if (body !== undefined) headers["content-type"] = "application/json";
  const qs = options.query ? `?${options.query}` : "";
  return new Request(`http://localhost/api/broka/${segments.join("/")}${qs}`, {
    method,
    headers,
    body: body === undefined ? undefined : JSON.stringify(body),
  });
}

function backend(status: number, body: unknown, headers: Record<string, string> = {}) {
  state.upstreamResponse = new Response(JSON.stringify(body), {
    status,
    headers: { "content-type": "application/json", ...headers },
  });
}

const storeId = fixtures.storeDetail.store.id as string;
const listingId = fixtures.listingDetail.listing.id as string;
const orderId = (fixtures.ordersList.items[0] as { id: string }).id;
const escrowId = fixtures.escrowDetail.record.id;

describe("marketplace proxy read allowlist and contracts", () => {
  beforeEach(() => {
    state.accessToken = "access-token";
    state.upstreamCalls = [];
    state.upstreamResponse = null;
  });

  it("allowlists only the intended marketplace and escrow read endpoints", () => {
    const expected: Array<[string, string]> = [
      ["admin/marketplace/stores", "marketplaceStores"],
      [`admin/marketplace/stores/${storeId}`, "marketplaceStoreDetail"],
      ["admin/marketplace/listings", "marketplaceListings"],
      ["admin/marketplace/listings/repeat-offenders", "marketplaceRepeatOffenders"],
      [`admin/marketplace/listings/${listingId}`, "marketplaceListingDetail"],
      ["admin/marketplace/featured", "marketplaceFeatured"],
      ["admin/marketplace/orders", "marketplaceOrders"],
      [`admin/marketplace/orders/${orderId}`, "marketplaceOrderDetail"],
      ["admin/marketplace/investigate", "marketplaceInvestigate"],
      ["admin/escrow-providers", "escrowProviders"],
      [`admin/escrow-providers/${escrowId}`, "escrowProviderDetail"],
    ];
    for (const [path, resource] of expected) {
      expect(isSafeAdminPath(path), path).toBe(true);
      expect(resourceForPath(path), path).toBe(resource);
    }
    for (const bad of [
      "admin/marketplace",
      "admin/marketplace/unknown",
      `admin/marketplace/stores/${storeId}/actions`,
      "admin/marketplace/stores/..",
      `admin/escrow-providers/${escrowId}/secret`,
      "admin/escrow-providers/../../audit",
    ]) {
      expect(isSafeAdminPath(bad), bad).toBe(false);
    }
  });

  it("forwards store list filters and validates the response", async () => {
    backend(200, fixtures.storesList);
    const segments = ["admin", "marketplace", "stores"];
    const response = await GET(req("GET", segments, undefined, { query: "status=suspended&limit=25&offset=0" }), context(...segments));
    expect(response.status).toBe(200);
    const json = await response.json();
    expect(json.items[0].id).toBe(fixtures.storesList.items[0].id);
    expect(state.upstreamCalls).toHaveLength(1);
    expect(state.upstreamCalls[0]).toMatchObject({
      path: "/admin/marketplace/stores?status=suspended&limit=25&offset=0",
      method: "GET",
      token: "access-token",
    });
  });

  it("validates detail reads including restricted and unrestricted conversation shapes", async () => {
    const detailNoConversations = {
      ...fixtures.orderDetail,
      conversation: { available: false, reason: "Requires can_view_order_conversations_admin.", messages: [] },
    };
    backend(200, detailNoConversations);
    const segs = ["admin", "marketplace", "orders", orderId];
    const r1 = await GET(req("GET", segs), context(...segs));
    expect(r1.status).toBe(200);
    expect((await r1.json()).conversation.available).toBe(false);

    backend(200, fixtures.orderDetail);
    const r2 = await GET(req("GET", segs), context(...segs));
    expect(r2.status).toBe(200);

    backend(200, fixtures.escrowDetail);
    const escrowSegs = ["admin", "escrow-providers", escrowId];
    const r3 = await GET(req("GET", escrowSegs), context(...escrowSegs));
    expect(r3.status).toBe(200);
  });

  it("returns 502 contract_validation_failed when upstream returns an invalid body", async () => {
    backend(200, { items: "not-an-array", total: -1 });
    const segs = ["admin", "marketplace", "stores"];
    const response = await GET(req("GET", segs), context(...segs));
    expect(response.status).toBe(502);
    expect(await response.json()).toMatchObject({ code: "contract_validation_failed" });
  });

  it("relays MFA and reauth challenge codes on reads", async () => {
    backend(403, { detail: "Multi-factor authentication verification is required." }, { "x-error-code": "MFA_REQUIRED" });
    const segs = ["admin", "marketplace", "orders"];
    const response = await GET(req("GET", segs), context(...segs));
    expect(response.status).toBe(403);
    expect(await response.json()).toMatchObject({ code: "MFA_REQUIRED" });
  });

  it("refuses non-allowlisted GET paths before any upstream call", async () => {
    const segs = ["admin", "marketplace", "unknown"];
    const response = await GET(req("GET", segs), context(...segs));
    expect(response.status).toBe(404);
    expect(await response.json()).toMatchObject({ code: "path_not_allowlisted" });
    expect(state.upstreamCalls).toHaveLength(0);
  });
});

describe("marketplace proxy mutation allowlist, strict inputs and outputs", () => {
  beforeEach(() => {
    state.accessToken = "access-token";
    state.upstreamCalls = [];
    state.upstreamResponse = null;
  });

  it("forwards a valid store action and rejects smuggled account fields", async () => {
    backend(200, fixtures.storeActionOut);
    const segs = ["admin", "marketplace", "stores", storeId, "actions"];
    const body = { action: "suspend", reason: "Counterfeit complaints under review", expected_version: 1 };
    const ok = await POST(req("POST", segs, body), context(...segs));
    expect(ok.status).toBe(200);
    expect(state.upstreamCalls).toHaveLength(1);
    expect(state.upstreamCalls[0].path).toBe(`/admin/marketplace/stores/${storeId}/actions`);
    expect(JSON.parse(String(state.upstreamCalls[0].body))).toEqual(body);

    // Smuggling owner account suspension or is_active into a store action is refused at the edge.
    const smuggled = await POST(
      req("POST", segs, { ...body, account_status: "suspended", is_active: false }),
      context(...segs),
    );
    expect(smuggled.status).toBe(422);
    expect(await smuggled.json()).toMatchObject({ code: "validation_failed" });
    expect(state.upstreamCalls).toHaveLength(1);

    const badUntil = await POST(
      req("POST", segs, { action: "note", reason: "Note only", expected_version: 1, suspended_until: "2027-01-01T00:00:00Z" }),
      context(...segs),
    );
    expect(badUntil.status).toBe(422);
    expect(state.upstreamCalls).toHaveLength(1);
  });

  it("enforces listing restriction dates and forbids seller lifecycle status overrides", async () => {
    backend(200, fixtures.listingActionOut);
    const segs = ["admin", "marketplace", "listings", listingId, "actions"];
    const missingDate = await POST(
      req("POST", segs, { action: "restrict", reason: "Temporary price check", expected_version: 1 }),
      context(...segs),
    );
    expect(missingDate.status).toBe(422);
    expect(state.upstreamCalls).toHaveLength(0);

    const lifecycleOverride = await POST(
      req("POST", segs, { action: "restore", reason: "Restore now", expected_version: 1, status: "active" }),
      context(...segs),
    );
    expect(lifecycleOverride.status).toBe(422);
    expect(state.upstreamCalls).toHaveLength(0);

    const ok = await POST(
      req("POST", segs, { action: "restrict", reason: "Temporary price check", expected_version: 1, restricted_until: "2027-01-01T00:00:00Z" }),
      context(...segs),
    );
    expect(ok.status).toBe(200);
    expect(state.upstreamCalls).toHaveLength(1);
  });

  it("preserves HTTP 201 on featured creation and rejects invalid windows or short reasons", async () => {
    backend(201, fixtures.featuredCreateOut);
    const segs = ["admin", "marketplace", "featured"];
    const valid = { listing_id: listingId, expires_at: "2027-01-01T00:00:00Z", reason: "Editorial launch highlight" };
    const created = await POST(req("POST", segs, valid), context(...segs));
    expect(created.status).toBe(201);
    expect(await created.json()).toMatchObject({ placement: { id: fixtures.featuredCreateOut.placement.id } });

    const shortReason = await POST(req("POST", segs, { ...valid, reason: "ab" }), context(...segs));
    expect(shortReason.status).toBe(422);
    expect(state.upstreamCalls).toHaveLength(1);

    const removeSegs = ["admin", "marketplace", "featured", fixtures.featuredCreateOut.placement.id, "remove"];
    backend(200, fixtures.featuredCreateOut);
    const removed = await POST(req("POST", removeSegs, { reason: "Campaign ended" }), context(...removeSegs));
    expect(removed.status).toBe(200);
  });

  it("validates order investigation actions and blocks status/payment fabrication fields", async () => {
    backend(200, fixtures.orderActionOut);
    const segs = ["admin", "marketplace", "orders", orderId, "actions"];

    const missingKind = await POST(
      req("POST", segs, { action: "restrict", reason: "Need payment review" }),
      context(...segs),
    );
    expect(missingKind.status).toBe(422);

    const strayKind = await POST(
      req("POST", segs, { action: "flag", reason: "Flagging suspicious buyer", restriction_kind: "other" }),
      context(...segs),
    );
    expect(strayKind.status).toBe(422);

    const fabricatePayment = await POST(
      req("POST", segs, { action: "resolve", reason: "Resolved with parties", payment_status: "paid", status: "completed" }),
      context(...segs),
    );
    expect(fabricatePayment.status).toBe(422);
    expect(state.upstreamCalls).toHaveLength(0);

    const ok = await POST(
      req("POST", segs, { action: "restrict", reason: "Need payment review", restriction_kind: "payment_review", expected_version: 0 }),
      context(...segs),
    );
    expect(ok.status).toBe(200);
    expect(state.upstreamCalls).toHaveLength(1);
  });

  it("requires an idempotency key on escrow draft creation and preserves 201", async () => {
    const segs = ["admin", "escrow-providers"];
    const createBody = { record: fixtures.escrowCreateOut.record, reason: "Adding new draft provider for review" };

    const noKey = await POST(req("POST", segs, createBody, { key: null }), context(...segs));
    expect(noKey.status).toBe(400);
    expect(await noKey.json()).toMatchObject({ code: "idempotency_key_required" });
    expect(state.upstreamCalls).toHaveLength(0);

    backend(201, fixtures.escrowCreateOut);
    const ok = await POST(req("POST", segs, createBody), context(...segs));
    expect(ok.status).toBe(201);
    expect(state.upstreamCalls).toHaveLength(1);
    expect(new Headers(state.upstreamCalls[0].headers).get("X-Idempotency-Key")).toBe(KEY);
  });

  it("validates escrow PATCH edits, reviews and status transitions including 202 approvals", async () => {
    backend(200, fixtures.escrowDetail);
    const editSegs = ["admin", "escrow-providers", escrowId];
    const edit = await PATCH(
      req("PATCH", editSegs, { patch: { tagline: "New tagline" }, reason: "Clarify public tagline", expected_version: 1 }),
      context(...editSegs),
    );
    expect(edit.status).toBe(200);
    expect(state.upstreamCalls[0].method).toBe("PATCH");

    const reviewSegs = ["admin", "escrow-providers", escrowId, "review"];
    const badOutcome = await POST(
      req("POST", reviewSegs, { area: "identity", outcome: "maybe", reason: "Checked registry" }),
      context(...reviewSegs),
    );
    expect(badOutcome.status).toBe(422);

    // Direct under_review transition returns the provider admin record.
    backend(200, { ...fixtures.escrowDetail, record: { ...fixtures.escrowDetail.record, status: "under_review" } });
    const statusSegs = ["admin", "escrow-providers", escrowId, "status"];
    const direct = await POST(
      req("POST", statusSegs, { status: "under_review", reason: "Submitting for review" }),
      context(...statusSegs),
    );
    expect(direct.status).toBe(200);
    expect((await direct.json()).record.status).toBe("under_review");

    // Two-person status change returns 202 approval-pending envelope and is NOT misreported as applied.
    backend(202, fixtures.escrowPendingOut);
    const staged = await POST(
      req("POST", statusSegs, { status: "suspended", reason: "Reported compliance issue" }),
      context(...statusSegs),
    );
    expect(staged.status).toBe(202);
    expect(await staged.json()).toMatchObject({ approval_required: true, approval: { id: fixtures.escrowPendingOut.approval.id } });

    // A 202 with an invalid body is refused rather than passed through.
    backend(202, { ok: true, message: "done?" });
    const bad202 = await POST(
      req("POST", statusSegs, { status: "approved", reason: "Attempting approval now" }),
      context(...statusSegs),
    );
    expect(bad202.status).toBe(502);
    expect(await bad202.json()).toMatchObject({ code: "contract_validation_failed" });

    // Strict status enum refuses arbitrary statuses.
    const draftTarget = await POST(
      req("POST", statusSegs, { status: "draft", reason: "Back to draft" }),
      context(...statusSegs),
    );
    expect(draftTarget.status).toBe(422);
  });

  it("relays REAUTH_REQUIRED from mutations and rejects CSRF and non-allowlisted mutations", async () => {
    const segs = ["admin", "marketplace", "stores", storeId, "actions"];
    backend(403, { detail: "Recent reauthentication is required." }, { "x-error-code": "REAUTH_REQUIRED" });
    const reauth = await POST(
      req("POST", segs, { action: "suspend", reason: "Counterfeit complaints", expected_version: 1 }),
      context(...segs),
    );
    expect(reauth.status).toBe(403);
    expect(await reauth.json()).toMatchObject({ code: "REAUTH_REQUIRED" });

    const csrf = await POST(
      req("POST", segs, { action: "suspend", reason: "Counterfeit complaints", expected_version: 1 }, { origin: "https://evil.example" }),
      context(...segs),
    );
    expect(csrf.status).toBe(403);
    expect(await csrf.json()).toMatchObject({ code: "csrf_origin_mismatch" });

    const notAllowed = ["admin", "marketplace", "orders", orderId, "refund"];
    const refund = await POST(req("POST", notAllowed, { amount: 100 }), context(...notAllowed));
    expect(refund.status).toBe(404);
    expect(await refund.json()).toMatchObject({ code: "mutation_not_allowlisted" });

    // Fund-custody operations are never allowlisted through the proxy.
    expect(isSafeAdminPath(`admin/marketplace/orders/${orderId}/release-funds`)).toBe(false);
    expect(state.upstreamCalls).toHaveLength(1);
  });
});
