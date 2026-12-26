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
      state.upstreamCalls.push({ path, method: init.method, headers: init.headers, body: init.body, token });
      return state.upstreamResponse ?? new Response("{}", { status: 200 });
    }),
    refreshAccessToken: vi.fn(),
  };
});

import { isSafeAdminPath, resourceForPath } from "@/lib/api/admin";
import { GET, POST } from "@/app/api/broka/[...path]/route";

const KEY = "governance-key-0001";

function context(...segments: string[]) {
  return { params: Promise.resolve({ path: segments }) };
}

function request(method: "GET" | "POST", path: string[], body?: unknown, options: { key?: string | null; origin?: string | null } = {}) {
  const headers: Record<string, string> = {};
  if (options.origin !== null) headers.origin = options.origin ?? "http://localhost";
  if (options.key !== null) headers["X-Idempotency-Key"] = options.key ?? KEY;
  if (body !== undefined) headers["content-type"] = "application/json";
  return new Request(`http://localhost/api/broka/${path.join("/")}`, {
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

const pendingApproval = {
  id: "apr_1",
  action_type: "admin.role_save",
  target_type: "platform",
  target_id: null,
  status: "pending",
  reason: "Need a role for analysts",
  requested_at: "2026-12-25T10:00:00Z",
  expires_at: "2026-12-25T10:30:00Z",
};

const pendingBody = {
  ok: true,
  approval_required: true,
  message: "This sensitive action requires approval by a second authorised administrator.",
  approval: pendingApproval,
};

const executedBody = {
  ok: true,
  status: "executed",
  approval: {
    ...pendingApproval,
    status: "executed",
    requested_by_id: "usr_1",
    requested_by_name: "Ada",
    decided_by_id: "usr_2",
    decided_by_name: "Grace",
    decided_at: "2026-12-25T10:05:00Z",
    executed_at: "2026-12-25T10:05:00Z",
  },
  result: { role_id: "role_1" },
  replayed: false,
};

const roleBody = {
  name: "Business Analyst",
  description: "Read-only analytics",
  permissions: ["can_view_analytics"],
  is_active: true,
  reason: "Need a role for analysts",
};

const statusBody = {
  user_id: "usr_1",
  is_admin: true,
  mfa_enabled: true,
  mfa_verified: false,
  mfa_status: "challenge",
  roles: ["operations"],
  direct_permissions: [],
  permissions: ["can_view_analytics"],
  recovery_codes_remaining: 10,
  reauthenticated: false,
  reauth_expires_at: null,
  idle_timeout_seconds: 1800,
  reauth_window_seconds: 300,
  session_mfa_max_age_seconds: 43200,
  session_id: "sess_1",
  session_started_at: "2026-12-25T09:00:00Z",
  session_last_active_at: "2026-12-25T10:00:00Z",
  session_idle_expires_at: "2026-12-25T10:30:00Z",
  mfa_enrolled_at: "2026-12-01T09:00:00Z",
  bootstrap_needed: false,
  server_time: "2026-12-25T10:00:00Z",
};

describe("governance read allowlist", () => {
  it("resolves every governance and MFA read to its contract", () => {
    expect(resourceForPath("admin/auth/status")).toBe("adminAuthStatus");
    expect(resourceForPath("admin/auth/sessions")).toBe("adminAuthSessions");
    expect(resourceForPath("admin/governance/administrators")).toBe("governanceAdministrators");
    expect(resourceForPath("admin/governance/roles")).toBe("governanceRoles");
    expect(resourceForPath("admin/governance/permissions-catalog")).toBe("governancePermissionsCatalog");
    expect(resourceForPath("admin/governance/security-settings")).toBe("governanceSecuritySettings");
    expect(resourceForPath("admin/governance/approvals")).toBe("governanceApprovals");
    for (const path of [
      "admin/auth/status",
      "admin/auth/sessions",
      "admin/governance/administrators",
      "admin/governance/roles",
      "admin/governance/permissions-catalog",
      "admin/governance/security-settings",
      "admin/governance/approvals",
    ]) {
      expect(isSafeAdminPath(path)).toBe(true);
    }
  });

  it("does not allowlist governance mutations as reads or unknown governance paths", () => {
    expect(isSafeAdminPath("admin/governance/roles/role_1")).toBe(false);
    expect(isSafeAdminPath("admin/governance/approvals/apr_1")).toBe(false);
    expect(isSafeAdminPath("admin/auth/bootstrap")).toBe(false);
    expect(resourceForPath("admin/governance/unknown")).toBeNull();
  });

  it("serves the MFA challenge status before verification and validates it", async () => {
    state.accessToken = "access-token";
    state.upstreamCalls = [];
    backend(200, statusBody);
    const response = await GET(request("GET", ["admin", "auth", "status"]), context("admin", "auth", "status"));
    expect(response.status).toBe(200);
    expect(await response.json()).toMatchObject({ mfa_status: "challenge", session_id: "sess_1" });
    expect(state.upstreamCalls[0]).toMatchObject({ path: "/admin/auth/status", method: "GET", token: "access-token" });
  });
});

describe("MFA and governance proxy errors", () => {
  beforeEach(() => {
    state.accessToken = "access-token";
    state.upstreamCalls = [];
  });

  it("relays an MFA challenge on reads instead of a dead-end forbidden", async () => {
    backend(403, { detail: "Multi-factor authentication verification is required.", code: "MFA_REQUIRED" }, { "x-error-code": "MFA_REQUIRED" });
    const response = await GET(request("GET", ["admin", "governance", "approvals"]), context("admin", "governance", "approvals"));
    expect(response.status).toBe(403);
    expect(await response.json()).toMatchObject({
      code: "MFA_REQUIRED",
      message: "Multi-factor authentication verification is required.",
    });
  });

  it("relays enrollment-required and reauth-required codes", async () => {
    backend(403, { detail: "Enroll first", code: "MFA_ENROLLMENT_REQUIRED" }, { "x-error-code": "MFA_ENROLLMENT_REQUIRED" });
    const enroll = await GET(request("GET", ["admin", "summary"]), context("admin", "summary"));
    expect(await enroll.json()).toMatchObject({ code: "MFA_ENROLLMENT_REQUIRED" });

    backend(403, { detail: "Reauthenticate first", code: "REAUTH_REQUIRED" }, { "x-error-code": "REAUTH_REQUIRED" });
    const reauth = await POST(request("POST", ["admin", "governance", "roles"], roleBody), context("admin", "governance", "roles"));
    expect(reauth.status).toBe(403);
    expect(await reauth.json()).toMatchObject({ code: "REAUTH_REQUIRED" });
  });

  it("keeps a plain permission 403 as forbidden", async () => {
    backend(403, { detail: "Missing permission: can_promote_admin" });
    const response = await GET(request("GET", ["admin", "governance", "roles"]), context("admin", "governance", "roles"));
    expect(response.status).toBe(403);
    expect(await response.json()).toMatchObject({ code: "forbidden" });
  });
});

describe("governance mutations and two-person approvals", () => {
  beforeEach(() => {
    state.accessToken = "access-token";
    state.upstreamCalls = [];
  });

  it("requires an idempotency key on every approval-staging mutation", async () => {
    const cases: Array<[string[], unknown]> = [
      [["admin", "governance", "roles"], roleBody],
      [["admin", "governance", "users", "usr_1", "roles"], { role_ids: ["role_1"], reason: "Promote to operations" }],
      [["admin", "governance", "users", "usr_1", "permissions"], { permissions: ["can_view_analytics"], mode: "add", reason: "Needs analytics" }],
      [["admin", "governance", "mass-restrictions"], { user_ids: ["usr_1"], action: "restrict", reason: "Abuse reports" }],
      [["admin", "governance", "security-settings"], { idle_timeout_seconds: 900, reason: "Tighten idle policy" }],
      [["admin", "governance", "approvals", "apr_1", "approve"], {}],
      [["admin", "governance", "approvals", "apr_1", "reject"], { reason: "Not justified" }],
      [["admin", "governance", "approvals", "apr_1", "cancel"], {}],
      [["admin", "governance", "users", "usr_1", "revoke-sessions"], { reason: "Suspected compromise" }],
    ];
    for (const [path, body] of cases) {
      backend(202, pendingBody);
      const response = await POST(request("POST", path, body, { key: null }), context(...path));
      expect(response.status, path.join("/")).toBe(400);
      expect(await response.json()).toMatchObject({ code: "idempotency_key_required" });
    }
    expect(state.upstreamCalls).toHaveLength(0);
  });

  it("forwards the key and returns the pending approval envelope with HTTP 202", async () => {
    backend(202, pendingBody);
    const response = await POST(request("POST", ["admin", "governance", "roles"], roleBody), context("admin", "governance", "roles"));
    expect(response.status).toBe(202);
    expect(await response.json()).toMatchObject({ approval_required: true, approval: { id: "apr_1", status: "pending" } });
    expect(state.upstreamCalls).toHaveLength(1);
    const call = state.upstreamCalls[0];
    expect(call).toMatchObject({ path: "/admin/governance/roles", method: "POST", token: "access-token" });
    expect(new Headers(call.headers).get("X-Idempotency-Key")).toBe(KEY);
    expect(JSON.parse(String(call.body))).toMatchObject({ name: "Business Analyst", reason: "Need a role for analysts" });
  });

  it("accepts an immediate execution as well as a pending approval", async () => {
    backend(200, executedBody);
    const response = await POST(request("POST", ["admin", "governance", "roles"], roleBody), context("admin", "governance", "roles"));
    expect(response.status).toBe(200);
    expect(await response.json()).toMatchObject({ status: "executed", result: { role_id: "role_1" } });
  });

  it("rejects a response that is neither pending nor executed", async () => {
    backend(202, { ok: true, message: "something else" });
    const response = await POST(request("POST", ["admin", "governance", "roles"], roleBody), context("admin", "governance", "roles"));
    expect(response.status).toBe(502);
    expect(await response.json()).toMatchObject({ code: "contract_validation_failed" });
  });

  it("refuses an unknown governance action before it reaches the backend", async () => {
    backend(202, pendingBody);
    const response = await POST(request("POST", ["admin", "governance", "roles", "role_1", "delete"], {}, { key: KEY }), context("admin", "governance", "roles", "role_1", "delete"));
    expect(response.status).toBe(404);
    expect(await response.json()).toMatchObject({ code: "mutation_not_allowlisted" });
    expect(state.upstreamCalls).toHaveLength(0);
  });

  it("refuses an approval with an unexpected body field", async () => {
    backend(200, executedBody);
    const response = await POST(
      request("POST", ["admin", "governance", "approvals", "apr_1", "approve"], { reason: "ok", requested_by_id: "usr_9" }),
      context("admin", "governance", "approvals", "apr_1", "approve"),
    );
    expect(response.status).toBe(422);
    expect(await response.json()).toMatchObject({ code: "validation_failed" });
    expect(state.upstreamCalls).toHaveLength(0);
  });

  it("relays the self-approval refusal code and message", async () => {
    backend(403, { detail: "You cannot approve your own approval request.", code: "SELF_APPROVAL_FORBIDDEN" }, { "x-error-code": "SELF_APPROVAL_FORBIDDEN" });
    const response = await POST(
      request("POST", ["admin", "governance", "approvals", "apr_1", "approve"], { reason: "self" }),
      context("admin", "governance", "approvals", "apr_1", "approve"),
    );
    expect(response.status).toBe(403);
    expect(await response.json()).toMatchObject({ code: "SELF_APPROVAL_FORBIDDEN", message: "You cannot approve your own approval request." });
  });

  it("returns the reject decision envelope", async () => {
    backend(200, { ok: true, approval: { ...pendingApproval, status: "rejected", decided_by_id: "usr_2", decision_reason: "Not justified" } });
    const response = await POST(
      request("POST", ["admin", "governance", "approvals", "apr_1", "reject"], { reason: "Not justified" }),
      context("admin", "governance", "approvals", "apr_1", "reject"),
    );
    expect(response.status).toBe(200);
    expect(await response.json()).toMatchObject({ ok: true, approval: { status: "rejected" } });
  });
});

describe("administrator self-service MFA routes", () => {
  beforeEach(() => {
    state.accessToken = "access-token";
    state.upstreamCalls = [];
  });

  it("does not demand an idempotency key for MFA enrollment and verification", async () => {
    backend(200, { ok: true, mfa_enabled: true, mfa_verified: true, recovery_codes: ["aaaa-bbbb"], recovery_codes_remaining: 1 });
    const response = await POST(
      request("POST", ["admin", "auth", "mfa", "enroll", "verify"], { code: "123456" }, { key: null }),
      context("admin", "auth", "mfa", "enroll", "verify"),
    );
    expect(response.status).toBe(200);
    expect(await response.json()).toMatchObject({ mfa_verified: true, recovery_codes: ["aaaa-bbbb"] });
  });

  it("validates the enrollment password body strictly", async () => {
    backend(200, { secret: "JBSWY3DPEHPK3PXP", otpauth_uri: "otpauth://totp/x", issuer: "BROKA Admin", digits: 6, period: 30 });
    const response = await POST(
      request("POST", ["admin", "auth", "mfa", "enroll", "start"], { password: "correct horse", extra: true }, { key: null }),
      context("admin", "auth", "mfa", "enroll", "start"),
    );
    expect(response.status).toBe(422);
    expect(state.upstreamCalls).toHaveLength(0);
  });

  it("returns session revocation results for self and governance paths", async () => {
    backend(200, { ok: true, session_id: "sess_2", revoked: true, already_ended: false });
    const own = await POST(
      request("POST", ["admin", "auth", "sessions", "sess_2", "revoke"], {}, { key: null }),
      context("admin", "auth", "sessions", "sess_2", "revoke"),
    );
    expect(own.status).toBe(200);
    expect(await own.json()).toMatchObject({ revoked: true });

    backend(200, { ok: true, user_id: "usr_1", ended_sessions: 3 });
    const other = await POST(
      request("POST", ["admin", "governance", "users", "usr_1", "revoke-sessions"], { reason: "Suspected compromise" }),
      context("admin", "governance", "users", "usr_1", "revoke-sessions"),
    );
    expect(other.status).toBe(200);
    expect(await other.json()).toMatchObject({ ended_sessions: 3 });
  });
});

describe("server-enforced idempotency on existing sensitive creations", () => {
  beforeEach(() => {
    state.accessToken = "access-token";
    state.upstreamCalls = [];
  });

  it("requires a key for a service communication draft and for cost entry creation", async () => {
    const draft = await POST(
      request("POST", ["admin", "communications"], { title: "t", body: "b" }, { key: null }),
      context("admin", "communications"),
    );
    expect(draft.status).toBe(400);
    expect(await draft.json()).toMatchObject({ code: "idempotency_key_required" });

    const cost = await POST(
      request("POST", ["admin", "revenue", "costs", "entries"], {}, { key: null }),
      context("admin", "revenue", "costs", "entries"),
    );
    expect(cost.status).toBe(400);
    expect(await cost.json()).toMatchObject({ code: "idempotency_key_required" });
    expect(state.upstreamCalls).toHaveLength(0);
  });
});
