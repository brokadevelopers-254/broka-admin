import "server-only";

import type { ApiResource, StaticAdminResource } from "@/types/broka";
import { BrokaApiError, parseUnknownJson, publicErrorMessage, upstreamFetch } from "@/lib/api/client";
import { parseAdminResource, AdminActionResultSchema, type AdminActionResult, type AdminResourcePayloads } from "@/lib/api/schemas";
import { ZodError } from "zod";

export type { StaticAdminResource };
export type DetailAdminResource = Extract<ApiResource, "userDetail" | "dealDetail" | "listingDetail" | "disputeDetail" | "storeDetail" | "communicationDetail" | "communicationRecipients" | "communicationStats" | "reportDetail" | "feedbackDetail" | "marketListingDetail" | "reportBuilderRunDetail" | "zenoConversationDetail" | "notificationDetail" | "notificationRecipients">;

export const ADMIN_ENDPOINTS: Record<StaticAdminResource, string> = {
  summary: "/admin/summary",
  users: "/admin/users",
  aiSavings: "/admin/ai-savings",
  ledgerIntegrity: "/admin/ledger-integrity",
  auditLogs: "/admin/audit-logs",
  fraudEvents: "/admin/fraud-events",
  transactions: "/admin/transactions",
  workflowVersions: "/admin/workflow-versions",
  eventMetrics: "/admin/event-metrics",
  eventCatalog: "/admin/event-catalog",
  econfirmDiagnostics: "/admin/diagnostics/econfirm",
  clientIpDiagnostics: "/admin/diagnostics/client-ip",
  health: "/health",
  opsSnapshot: "/admin/ops-snapshot",
  deals: "/admin/deals",
  listings: "/admin/listings",
  stores: "/admin/stores",
  disputes: "/admin/disputes",
  payments: "/admin/payments",
  financeIntegrity: "/admin/finance-integrity",
  serviceHealth: "/admin/health/services",
  zenoActivity: "/admin/zeno/activity",
  communications: "/admin/communications",
  notifications: "/admin/notifications",
  notificationSenders: "/admin/notifications/senders",
  notificationConfig: "/admin/notifications/config",
  workerDiagnostics: "/admin/communications/diagnostics/worker",
  alerts: "/admin/alerts",
  revenue: "/admin/revenue",
  timeseries: "/admin/analytics/timeseries",
  productionCosts: "/admin/revenue/costs/services",
  productionCostEntries: "/admin/revenue/costs/entries",
  productionCostSummary: "/admin/revenue/costs/summary",
  productionCostUsage: "/admin/revenue/costs/usage",
  productionCostPricing: "/admin/revenue/costs/pricing",
  productionCostAdjustments: "/admin/revenue/costs/adjustments",
  intelligencePulse: "/admin/intelligence/pulse",
  intelligenceInsights: "/admin/intelligence/insights",
  intelligenceCategories: "/admin/intelligence/categories",
  intelligenceGeography: "/admin/intelligence/geography",
  intelligenceFunnel: "/admin/intelligence/funnel",
  intelligenceCohorts: "/admin/intelligence/cohorts",
  intelligenceSellers: "/admin/intelligence/sellers",
  marketOverview: "/admin/intelligence/market/overview",
  marketRankings: "/admin/intelligence/market/rankings",
  marketPerformance: "/admin/intelligence/market/performance",
  marketDemand: "/admin/intelligence/market/demand",
  marketAnomalies: "/admin/intelligence/market/anomalies",
  marketModels: "/admin/intelligence/market/models",
  reports: "/admin/reports",
  reportPreview: "/admin/reports/preview",
  feedback: "/admin/feedback",
  // Signed-in sessions and foreground activity (backend api/domains/admin/activity.py).
  activityLive: "/admin/activity/live",
  activityEngagement: "/admin/activity/engagement",
  activityRetention: "/admin/activity/retention",
  activityUsers: "/admin/activity/users",
  commandCenter: "/admin/command-center",
  // Operations over time (backend api/core/operations.py) and the report builder.
  operations: "/admin/operations",
  reportBuilderCatalog: "/admin/report-builder/catalog",
  reportBuilderRuns: "/admin/report-builder/runs",
  reportBuilderDefinitions: "/admin/report-builder/definitions",
  // Operations figures judged against their own history (backend api/core/ops_anomalies.py).
  operationsAnomalies: "/admin/operations/anomalies",
  feedbackStats: "/admin/feedback/stats",
  // Jarvis Mode (backend api/domains/admin_zeno). Reads only; the chat POST and
  // conversation DELETE are mutation operations, not listed here.
  zenoStatus: "/admin/zeno/status",
  zenoBriefing: "/admin/zeno/briefing",
  zenoConversations: "/admin/zeno/conversations",
  // Administrator security, MFA and governance (Phase 1).
  adminAuthStatus: "/admin/auth/status",
  adminAuthSessions: "/admin/auth/sessions",
  governanceAdministrators: "/admin/governance/administrators",
  governanceRoles: "/admin/governance/roles",
  governancePermissionsCatalog: "/admin/governance/permissions-catalog",
  governanceSecuritySettings: "/admin/governance/security-settings",
  governanceApprovals: "/admin/governance/approvals",
  // Marketplace and commerce administration (Phase 2).
  marketplaceStores: "/admin/marketplace/stores",
  marketplaceListings: "/admin/marketplace/listings",
  marketplaceFeatured: "/admin/marketplace/featured",
  marketplaceOrders: "/admin/marketplace/orders",
  marketplaceRepeatOffenders: "/admin/marketplace/listings/repeat-offenders",
  marketplaceInvestigate: "/admin/marketplace/investigate",
  escrowProviders: "/admin/escrow-providers",
  adminGlobalSearch: "/admin/search",
  governanceUiPreferences: "/admin/governance/preferences",
  governancePlatformConfig: "/admin/governance/platform-config",
  governanceNotificationPrefs: "/admin/governance/notification-preferences",
  // Analytics, communications, operational intelligence and oversight (Phase 4).
  intelligenceWorkspace: "/admin/intelligence/workspace",
  intelligenceHistorical: "/admin/intelligence/historical",
  integrationHealth: "/admin/health/integrations",
  operationsJobs: "/admin/operations/jobs",
  deliverySummary: "/admin/delivery/summary",
  marketplaceConversations: "/admin/marketplace/conversations",
  marketplaceConversationThread: "/admin/marketplace/conversations/thread",
};

const DETAIL_PATTERNS: Array<{ pattern: RegExp; resource: ApiResource }> = [
  { pattern: /^admin\/users\/([^/]+)$/, resource: "userDetail" },
  { pattern: /^admin\/activity\/users\/([^/]+)$/, resource: "activityUserProfile" },
  { pattern: /^admin\/users\/([^/]+)\/moderation$/, resource: "userModeration" },
  { pattern: /^admin\/deals\/([^/]+)$/, resource: "dealDetail" },
  { pattern: /^admin\/listings\/([^/]+)$/, resource: "listingDetail" },
  { pattern: /^admin\/disputes\/([^/]+)$/, resource: "disputeDetail" },
  { pattern: /^admin\/stores\/([^/]+)$/, resource: "storeDetail" },
  { pattern: /^admin\/marketplace\/stores\/([^/]+)$/, resource: "marketplaceStoreDetail" },
  { pattern: /^admin\/marketplace\/listings\/([^/]+)$/, resource: "marketplaceListingDetail" },
  { pattern: /^admin\/marketplace\/orders\/([^/]+)$/, resource: "marketplaceOrderDetail" },
  { pattern: /^admin\/escrow-providers\/([A-Za-z0-9_-]{1,64})$/, resource: "escrowProviderDetail" },
  { pattern: /^admin\/communications\/([^/]+)$/, resource: "communicationDetail" },
  // Static paths under admin/notifications (config, senders) resolve from
  // RESOURCE_BY_PATH first; broadcast ids are UUIDs.
  { pattern: /^admin\/notifications\/([A-Za-z0-9-]+)$/, resource: "notificationDetail" },
  { pattern: /^admin\/notifications\/([A-Za-z0-9-]+)\/recipients$/, resource: "notificationRecipients" },
  { pattern: /^admin\/communications\/([^/]+)\/recipients$/, resource: "communicationRecipients" },
  { pattern: /^admin\/communications\/([^/]+)\/stats$/, resource: "communicationStats" },
  // Static paths under these prefixes (reports/preview, feedback/stats) are
  // resolved from RESOURCE_BY_PATH first; ids are UUIDs.
  { pattern: /^admin\/intelligence\/market\/listings\/([A-Za-z0-9-]+)$/, resource: "marketListingDetail" },
  { pattern: /^admin\/reports\/([A-Za-z0-9-]+)$/, resource: "reportDetail" },
  { pattern: /^admin\/report-builder\/runs\/([A-Za-z0-9-]+)$/, resource: "reportBuilderRunDetail" },
  { pattern: /^admin\/feedback\/([A-Za-z0-9-]+)$/, resource: "feedbackDetail" },
  // A conversation id is the backend's UUID4 string; any other segment is refused.
  { pattern: /^admin\/zeno\/conversations\/([0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{12})$/, resource: "zenoConversationDetail" },
];

// "." and ".." are not ids: fetch() resolves them, so admin/communications/..
// would leave the allowlisted prefix (admin/communications/../cancel is
// admin/cancel upstream). Any path containing one is refused outright.
export function hasDotSegment(path: string): boolean {
  return normalizePath(path).split("?")[0].split("/").some((segment) => {
    let decoded = segment;
    try { decoded = decodeURIComponent(segment); } catch { return true; }
    return decoded === "." || decoded === ".." || decoded.includes("/") || decoded.includes("\\");
  });
}

/** One path segment that can safely be interpolated as a record id. */
export function isSafeIdSegment(value: string): boolean {
  return value.length > 0 && value.length <= 128 && !hasDotSegment(value) && /^[A-Za-z0-9._:-]+$/.test(value);
}

// The SSE stream is a text/event-stream passthrough, not a JSON resource, so
// it is allowlisted here but has no entry in AdminResourceSchemas.
const STREAM_PATHS = new Set(["admin/alerts/stream"]);

const RESOURCE_BY_PATH = new Map(Object.entries(ADMIN_ENDPOINTS).map(([resource, path]) => [path.slice(1), resource as ApiResource]));

// The proxy route hands over a path without a leading slash; callers that
// pass the request path keep it. Normalise here so both work.
function normalizePath(path: string): string {
  return path.startsWith("/") ? path.slice(1) : path;
}

export function isStreamPath(path: string): boolean {
  return STREAM_PATHS.has(normalizePath(path).split("?")[0]);
}

export function resourceForPath(path: string): ApiResource | null {
  const normalized = normalizePath(path);
  const direct = RESOURCE_BY_PATH.get(normalized);
  if (direct) return direct;
  return DETAIL_PATTERNS.find((entry) => entry.pattern.test(normalized))?.resource ?? null;
}

export function isSafeAdminPath(path: string): boolean {
  const normalized = normalizePath(path);
  // Query strings never reach this check (the proxy strips them before
  // allowlisting), but tolerate them here for direct callers.
  const bare = normalized.split("?")[0];
  if (hasDotSegment(bare)) return false;
  return RESOURCE_BY_PATH.has(bare) || STREAM_PATHS.has(bare) || DETAIL_PATTERNS.some((entry) => entry.pattern.test(bare));
}

export function validateAdminResource(resource: ApiResource, payload: unknown): AdminResourcePayloads[typeof resource] {
  try {
    return parseAdminResource(resource, payload);
  } catch (error) {
    if (error instanceof ZodError) {
      console.error(JSON.stringify({ event: "admin_contract_validation_failed", resource, issues: error.issues.map((issue) => ({ path: issue.path, code: issue.code })) }));
      throw new BrokaApiError("The BROKA API returned data that does not match the verified admin contract.", 502, "invalid-response");
    }
    throw error;
  }
}

export async function getAdminResource<K extends StaticAdminResource>(resource: K, accessToken: string, query?: URLSearchParams): Promise<AdminResourcePayloads[K]> {
  const suffix = query?.size ? `?${query.toString()}` : "";
  const response = await upstreamFetch(`${ADMIN_ENDPOINTS[resource]}${suffix}`, { method: "GET" }, accessToken);
  if (!response.ok) {
    const code = response.status === 401 ? "unauthorized" : response.status === 403 ? "forbidden" : "upstream";
    throw new BrokaApiError(publicErrorMessage(response), response.status, code);
  }
  return validateAdminResource(resource, await parseUnknownJson(response)) as AdminResourcePayloads[K];
}

export type AdminAction = {
  path: string;
  method: "POST";
  reasonRequired: boolean;
};

export const USER_ACTIONS: Record<string, AdminAction> = {
  flag: { path: "/admin/users/{user_id}/flag", method: "POST", reasonRequired: true },
  unflag: { path: "/admin/users/{user_id}/unflag", method: "POST", reasonRequired: false },
  "recompute-trust": { path: "/admin/users/{user_id}/recompute-trust", method: "POST", reasonRequired: false },
  "promote-admin": { path: "/admin/users/{user_id}/promote-admin", method: "POST", reasonRequired: true },
  // Offboarding: the backend refuses the caller's own access and the last
  // administrator's.
  "revoke-admin": { path: "/admin/users/{user_id}/revoke-admin", method: "POST", reasonRequired: true },
};

export const FRAUD_EVENT_ACTIONS: Record<string, AdminAction> = {
  resolve: { path: "/admin/fraud-events/{event_id}/resolve", method: "POST", reasonRequired: false },
};

function fillPath(template: string, params: Record<string, string>): string {
  return Object.entries(params).reduce((path, [key, value]) => path.replace(`{${key}}`, encodeURIComponent(value)), template);
}

export async function runVerifiedAdminAction(
  action: AdminAction,
  params: Record<string, string>,
  accessToken: string,
  options: { idempotencyKey?: string; reason?: string; requestId?: string } = {},
): Promise<AdminActionResult> {
  const path = fillPath(action.path, params);
  const headers: Record<string, string> = {};
  // The backend idempotency guard reads X-Idempotency-Key; sending only
  // Idempotency-Key silently disables replay protection.
  if (options.idempotencyKey) headers["X-Idempotency-Key"] = options.idempotencyKey;
  // Forward our request id so the backend audit row correlates with the
  // request_id the dashboard echoes back to the operator.
  if (options.requestId) headers["X-Request-ID"] = options.requestId;
  const reason = options.reason?.trim();
  if (reason) headers["Content-Type"] = "application/json";
  const response = await upstreamFetch(path, {
    method: action.method,
    headers: Object.keys(headers).length ? headers : undefined,
    body: reason ? JSON.stringify({ reason }) : undefined,
  }, accessToken);
  if (!response.ok) {
    const code = response.status === 401 ? "unauthorized" : response.status === 403 ? "forbidden" : response.status === 422 ? "invalid" : "upstream";
    // A sensitive action can be refused for a step-up or MFA reason, with a
    // stable code and a specific message. Relay both so the dashboard can
    // prompt for reauthentication instead of claiming "not authorized".
    let detail: string | undefined;
    let apiCode: string | undefined;
    try {
      const body = (await response.json()) as { detail?: unknown; message?: unknown; code?: unknown };
      if (typeof body.detail === "string" && body.detail.trim()) detail = body.detail.trim().slice(0, 300);
      else if (typeof body.message === "string" && body.message.trim()) detail = body.message.trim().slice(0, 300);
      if (typeof body.code === "string" && body.code.trim()) apiCode = body.code.trim();
    } catch {
      detail = undefined;
    }
    const headerCode = response.headers.get("x-error-code")?.trim();
    throw new BrokaApiError(detail || publicErrorMessage(response), response.status, code, apiCode ?? (headerCode || undefined));
  }
  const payload = AdminActionResultSchema.safeParse(await parseUnknownJson(response));
  if (!payload.success) {
    console.error(JSON.stringify({ event: "admin_contract_validation_failed", action: action.path, issues: payload.error.issues.map((issue) => ({ path: issue.path, code: issue.code })) }));
    throw new BrokaApiError("The BROKA API returned an invalid administrative action result.", 502, "invalid-response");
  }
  return payload.data;
}
