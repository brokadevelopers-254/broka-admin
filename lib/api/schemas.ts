import { z } from "zod";
import {
  DeliverySummarySchema,
  IntelligenceHistoricalSchema,
  IntelligenceWorkspaceSchema,
  IntegrationHealthSchema,
  MarketplaceConversationThreadSchema,
  MarketplaceConversationsSchema,
  OperationsJobsSchema,
} from "@/lib/api/phase4-schemas";
import {
  AdminAuthStatusSchema,
  AdminSessionsSchema,
  GovernanceAdministratorsSchema,
  GovernanceApprovalsSchema,
  GovernancePermissionCatalogSchema,
  GovernanceRolesSchema,
  GovernanceSecuritySettingsSchema,
  AdminSearchResponseSchema,
  UiPreferencesOutSchema,
  PlatformConfigOutSchema,
  NotificationPrefsOutSchema,
} from "@/lib/api/governance-schemas";

import {
  CategoriesResponseSchema,
  CohortsResponseSchema,
  FeedbackDetailSchema,
  FeedbackPageSchema,
  FeedbackStatsSchema,
  FunnelResponseSchema,
  GeographyResponseSchema,
  InsightsResponseSchema,
  PulseSchema,
  ReportDetailSchema,
  ReportListSchema,
  SellersResponseSchema,
} from "@/lib/api/intelligence-schemas";

import {
  MarketAnomaliesSchema,
  MarketDemandSchema,
  MarketListingDetailSchema,
  MarketModelsSchema,
  MarketOverviewSchema,
  MarketPerformanceSchema,
  MarketRankingsSchema,
} from "@/lib/api/market-schemas";

import { OperationsAnomaliesSchema, OperationsSchema } from "@/lib/api/operations-schemas";
import {
  NotificationBroadcastSchema,
  NotificationConfigSchema,
  NotificationListSchema,
  NotificationRecipientsSchema,
  NotificationSenderListSchema,
} from "@/lib/api/notification-schemas";
import { CatalogSchema, DefinitionListSchema, RunDetailSchema, RunListSchema } from "@/lib/api/report-builder-schemas";
import {
  ZenoBriefingSchema,
  ZenoConversationDetailSchema,
  ZenoConversationListSchema,
  ZenoStatusSchema,
} from "@/lib/api/jarvis-schemas";
import {
  EscrowProviderAdminSchema,
  EscrowProvidersListResponseSchema,
  FeaturedListResponseSchema,
  InvestigateSearchResponseSchema,
  MarketplaceListingDetailResponseSchema,
  MarketplaceListingsResponseSchema,
  MarketplaceOrderDetailSchema,
  MarketplaceOrdersResponseSchema,
  MarketplaceStoreDetailResponseSchema,
  MarketplaceStoresResponseSchema,
  RepeatOffendersResponseSchema,
} from "@/lib/api/marketplace-schemas";

const nullableString = z.string().nullable();
const isoDate = nullableString;
const money = z.number();
const countMap = z.record(z.string(), z.number().int().nonnegative());
const nullableMoney = z.number().nullable();

// The three status-filtered counts are optional so the dashboard keeps
// working against backends that predate them; the UI labels them as
// requiring the backend upgrade instead of hiding the gap.
export const AdminSummarySchema = z.object({
  users: z.number().int().nonnegative(),
  listings: z.number().int().nonnegative(),
  listings_active: z.number().int().nonnegative().optional(),
  deals: z.number().int().nonnegative(),
  deals_released: z.number().int().nonnegative().optional(),
  commission_earned_kes: money.nonnegative(),
  disputes: z.number().int().nonnegative(),
  dispute_cases_active: z.number().int().nonnegative().optional(),
  flagged_users: z.number().int().nonnegative(),
});

export const AdminUserSchema = z.object({
  id: z.string(), name: z.string(), email: nullableString, phone: nullableString,
  is_admin: z.boolean(), is_verified: z.boolean(), trust_score: z.number(), trust_band: z.string(),
  is_flagged: z.boolean(),
  account_status: z.enum(["active", "restricted", "suspended"]).optional(),
  suspended_until: isoDate.optional(),
  completed_deals: z.number().int().nonnegative(), rating: z.number().nullable(), created_at: isoDate,
});
export const AdminUsersSchema = z.array(AdminUserSchema);

export const OwnerStatsSchema = z.object({
  deals_as_seller: z.number().int().nonnegative(), deals_as_buyer: z.number().int().nonnegative(),
  released_deals: z.number().int().nonnegative(), refunded_deals: z.number().int().nonnegative(),
  disputed_deals: z.number().int().nonnegative(), open_fraud_events: z.number().int().nonnegative(),
});

export const AdminUserDetailSchema = z.object({
  user: z.object({
    id: z.string(), name: z.string(), email: nullableString, phone: nullableString,
    is_admin: z.boolean(), is_verified: z.boolean(), phone_verified: z.boolean(), email_verified: z.boolean(),
    account_type: nullableString, seller_tier: nullableString, is_premium: z.boolean(),
    trust_score: z.number(), trust_band: z.string(), is_flagged: z.boolean(),
    completed_deals: z.number().int().nonnegative(), rating: z.number().nullable(),
    last_seen: isoDate, created_at: isoDate,
  }),
  stats: OwnerStatsSchema,
  recent_deals: z.array(z.object({
    id: z.string(), listing_id: nullableString, seller_id: z.string(), buyer_id: z.string(),
    agreed_price: money, commission: money, status: nullableString, created_at: isoDate,
    delivery_confirmed_at: isoDate, released_at: isoDate, refunded_at: isoDate,
    refund_outcome: nullableString, refund_requested_at: isoDate, dispute_branch: nullableString, leak_flag: z.boolean(),
  })),
  fraud_events: z.array(z.object({
    id: z.string(), reason: z.string(), triggered_by: nullableString, trust_score_at_flag: z.number().nullable(),
    reviewed_by_admin: z.boolean(), resolved: z.boolean(), created_at: isoDate,
  })),
  recent_audit: z.array(z.object({
    id: z.string(), actor_id: z.string(), action: z.string(), resource_type: z.string(),
    resource_id: z.string(), detail: z.string(), created_at: isoDate,
  })),
  generated_at: isoDate,
});

export const AdminActionResultSchema = z.object({
  ok: z.boolean().optional(), changed: z.boolean().optional(), already_flagged: z.boolean().optional(),
  user_id: z.string().optional(), trust_score: z.number().optional(), trust_band: z.string().optional(),
  is_admin: z.boolean().optional(), id: z.string().optional(), resolved: z.boolean().optional(),
  // Administrator promotion/offboarding is staged for two-person approval:
  // a 202 carries the pending envelope, never a completed change.
  approval_required: z.boolean().optional(), approval: z.unknown().optional(), message: z.string().optional(),
  already_admin: z.boolean().optional(), already_revoked: z.boolean().optional(),
}).passthrough();
export type AdminActionResult = z.infer<typeof AdminActionResultSchema>;

export const AiSavingsSchema = z.object({
  classification_calls_avoided_by_prefilter: z.number().int().nonnegative(),
  classification_calls_avoided_by_cache: z.number().int().nonnegative(),
  classification_calls_made: z.number().int().nonnegative(),
  classification_requests_total: z.number().int().nonnegative(),
  avoided_fraction: z.number().min(0).max(1),
});

export const LedgerIntegritySchema = z.object({
  total_credits_kes: money, total_debits_kes: money, balanced: z.boolean(), discrepancy_kes: money.nonnegative(),
  negative_escrow_deals: z.array(z.object({ deal_id: z.string(), escrow_balance_kes: money })), escrow_integrity_ok: z.boolean(),
});

export const AuditLogSchema = z.object({
  id: z.string(), actor_id: z.string(), action: z.string(), resource_type: z.string(), resource_id: z.string(),
  detail: z.string(), ip_address: nullableString, created_at: isoDate,
});
export const AuditLogsSchema = z.array(AuditLogSchema);

export const FraudEventSchema = z.object({
  id: z.string(), user_id: z.string(), reason: z.string(), triggered_by: nullableString, trust_score_at_flag: z.number().nullable(),
  reviewed_by_admin: z.boolean(), resolved: z.boolean(), created_at: isoDate,
});
export const FraudEventsSchema = z.array(FraudEventSchema);

export const TransactionSchema = z.object({
  id: z.string(), deal_id: z.string(), buyer_id: z.string(), phone: nullableString, amount: money,
  mpesa_receipt: nullableString, status: z.string(), created_at: isoDate,
});
export const TransactionsSchema = z.array(TransactionSchema);

export const WorkflowVersionsSchema = z.object({ current_version: z.string(), versions: z.unknown() });
export const EventMetricsSchema = z.object({
  total_events: z.number().int().nonnegative(), by_type: countMap, registered_handlers: countMap,
  scope: z.literal("process_local").optional(), durability: z.literal("none").optional(),
});
export const EventCatalogSchema = z.object({ total_event_types: z.number().int().nonnegative(), by_domain: z.record(z.string(), z.array(z.string())) });

export const EconfirmDiagnosticsSchema = z.object({
  configured: z.boolean(), base_url: z.string(), call: z.string(), ok: z.boolean(), response: z.unknown().optional(),
  error: z.string().optional(), status_code: z.number().optional(), message: z.string().optional(), provider_detail: z.unknown().optional(),
}).passthrough();

export const ClientIpDiagnosticsSchema = z.object({
  resolved: nullableString, source: z.string(), peer: nullableString,
  headers: z.record(z.string(), nullableString),
  config: z.object({ client_ip_header: nullableString, trusted_proxy_hops: z.number().int().nonnegative(), storefront_key_set: z.boolean() }),
});

export const HealthSchema = z.object({ status: z.literal("healthy"), version: z.string() });

// ── Operations surface (GET /admin/ops-*, read-only) ─────────────────────────

export const OpsSnapshotSchema = z.object({
  generated_at: isoDate, timezone: z.literal("UTC"), window_hours: z.number().int().positive(),
  definitions: z.record(z.string(), z.string()),
  users: z.object({
    total: z.number().int().nonnegative(), new_current: z.number().int().nonnegative(), new_previous: z.number().int().nonnegative(),
    flagged: z.number().int().nonnegative(), high_risk: z.number().int().nonnegative(), admins: z.number().int().nonnegative(),
  }),
  listings: z.object({
    total: z.number().int().nonnegative(), by_status: countMap, active: z.number().int().nonnegative(),
    created_current: z.number().int().nonnegative(), created_previous: z.number().int().nonnegative(),
  }),
  deals: z.object({
    total: z.number().int().nonnegative(), by_status: countMap,
    created_current: z.number().int().nonnegative(), created_previous: z.number().int().nonnegative(),
    released_current: z.number().int().nonnegative(), released_previous: z.number().int().nonnegative(),
  }),
  commission: z.object({
    released_total_kes: money, released_current_kes: money, released_previous_kes: money,
  }),
  disputes: z.object({
    legacy_total: z.number().int().nonnegative(), legacy_open: z.number().int().nonnegative(),
    cases_total: z.number().int().nonnegative(), cases_active: z.number().int().nonnegative(), cases_by_state: countMap,
  }),
  fraud: z.object({ events_total: z.number().int().nonnegative(), events_open: z.number().int().nonnegative() }),
  payments: z.object({
    mpesa: countMap, zetupay: countMap,
    zetupay_unfinished: z.number().int().nonnegative(), mpesa_pending: z.number().int().nonnegative(),
  }),
  escrow: z.object({
    by_status: countMap, open: z.number().int().nonnegative(), payout_failed: z.number().int().nonnegative(),
    release_pending: z.number().int().nonnegative(), completed: z.number().int().nonnegative(),
    awaiting_manual_refund: z.number().int().nonnegative(),
  }),
  media: z.object({ pending_total: z.number().int().nonnegative(), pending_by_kind: countMap }),
  ledger: z.object({
    balanced: z.boolean(), discrepancy_kes: money.nonnegative(),
    negative_escrow_deals: z.number().int().nonnegative(), escrow_held_kes: money,
  }),
});

export const DealItemSchema = z.object({
  id: z.string(), listing_id: nullableString, seller_id: z.string(), buyer_id: z.string(),
  agreed_price: money, commission: money, status: nullableString, created_at: isoDate,
  delivery_confirmed_at: isoDate, released_at: isoDate, refunded_at: isoDate,
  refund_outcome: nullableString, refund_requested_at: isoDate, dispute_branch: nullableString, leak_flag: z.boolean(),
});

export const AdminDealsSchema = z.object({
  items: z.array(DealItemSchema), total: z.number().int().nonnegative(),
  limit: z.number().int().positive(), offset: z.number().int().nonnegative(),
  status_counts: countMap, generated_at: isoDate,
});

export const AdminDealDetailSchema = z.object({
  deal: DealItemSchema,
  ledger_entries: z.array(z.object({
    id: z.string(), account: z.string(), direction: z.string(), amount_kes: money,
    description: nullableString, ref_id: nullableString, created_at: isoDate,
  })),
  external_escrows: z.array(z.object({
    id: z.string(), payment_no: z.number().nullable(), provider: z.string(), provider_transaction_id: nullableString,
    status: z.string(), provider_raw_status: nullableString, amount: money, currency: nullableString,
    merchant_commission_amount: nullableMoney, provider_fee_amount: nullableMoney, last_checked_at: isoDate,
    funding_initiated_at: isoDate, funded_at: isoDate, release_initiated_at: isoDate, released_at: isoDate,
    last_error: nullableString, created_at: isoDate,
  })),
  mpesa_transactions: z.array(z.object({
    id: z.string(), amount: money, mpesa_receipt: nullableString, status: nullableString, created_at: isoDate,
  })),
  dispute_cases: z.array(z.object({
    id: z.string(), state: nullableString, dispute_type: nullableString, branch: nullableString,
    rule_decision: nullableString, rule_decision_reason: nullableString, fund_action: nullableString,
    fund_amount: nullableMoney, resolved_by: nullableString, created_at: isoDate, closed_at: isoDate,
  })),
  generated_at: isoDate,
});

export const AdminListingItemSchema = z.object({
  id: z.string(), name: z.string(), seller_id: z.string(), store_id: nullableString, category: z.string(),
  price: money, status: nullableString, listing_type: nullableString, location_name: nullableString,
  views: z.number().int().nonnegative(), is_featured: z.boolean(), created_at: isoDate,
});
export const AdminListingsSchema = z.object({
  items: z.array(AdminListingItemSchema), total: z.number().int().nonnegative(),
  limit: z.number().int().positive(), offset: z.number().int().nonnegative(),
  status_counts: countMap, generated_at: isoDate,
});

export const AdminStoreItemSchema = z.object({
  id: z.string(), name: z.string(), slug: z.string(), owner_id: z.string(), category: nullableString,
  county: nullableString, is_active: z.boolean(), deleted_at: isoDate, created_at: isoDate,
});
export const AdminStoresSchema = z.object({
  items: z.array(AdminStoreItemSchema), total: z.number().int().nonnegative(),
  limit: z.number().int().positive(), offset: z.number().int().nonnegative(), generated_at: isoDate,
});

export const AdminDisputeItemSchema = z.object({
  id: z.string(), deal_id: nullableString, opener_id: nullableString, dispute_type: nullableString,
  branch: nullableString, state: nullableString, ai_recommendation: nullableString, rule_decision: nullableString,
  rule_decision_reason: nullableString, fund_action: nullableString, fund_amount: nullableMoney,
  resolved_by: nullableString, created_at: isoDate, updated_at: isoDate, closed_at: isoDate,
  age_hours: z.number().nullable(), deal_amount_kes: nullableMoney, deal_seller_id: nullableString, deal_buyer_id: nullableString,
});
export const AdminDisputesSchema = z.object({
  items: z.array(AdminDisputeItemSchema), total: z.number().int().nonnegative(),
  limit: z.number().int().positive(), offset: z.number().int().nonnegative(),
  state_counts: countMap, legacy: z.object({ total: z.number().int().nonnegative(), open: z.number().int().nonnegative() }),
  generated_at: isoDate,
});

export const AdminPaymentItemSchema = z.object({
  id: z.string(), source: z.enum(["mpesa", "zetupay"]), reference: nullableString, user_id: nullableString,
  deal_id: nullableString, purpose: nullableString, amount: money, status: nullableString, created_at: isoDate,
});
export const AdminPaymentsSchema = z.object({
  items: z.array(AdminPaymentItemSchema),
  counts: z.object({ mpesa: countMap, zetupay: countMap }),
  limit: z.number().int().positive(), generated_at: isoDate,
});

export const FinanceIntegritySchema = z.object({
  generated_at: isoDate,
  definitions: z.record(z.string(), z.string()),
  ledger: LedgerIntegritySchema,
  commission: z.object({ released_deals_kes: money, ledger_revenue_credits_kes: money, gap_kes: money }),
  released_deals_without_release_entries: z.object({
    count: z.number().int().nonnegative(),
    sample: z.array(z.object({ deal_id: z.string(), commission: money, released_at: isoDate })),
  }),
  released_deals_without_revenue_credit: z.object({
    count: z.number().int().nonnegative(),
    sample: z.array(z.object({ deal_id: z.string(), commission: money, released_at: isoDate })),
  }),
  escrow_held_kes: money,
  refund_payable_kes: money,
  awaiting_manual_refund: z.object({
    count: z.number().int().nonnegative(),
    sample: z.array(z.object({ deal_id: z.string(), agreed_price_kes: money, refund_outcome: nullableString, refund_requested_at: isoDate })),
  }),
  payments: z.object({ mpesa: countMap, zetupay: countMap }),
  econfirm: z.object({ by_status: countMap }),
});

export const ServiceHealthSchema = z.object({
  generated_at: isoDate,
  checks: z.array(z.object({
    name: z.string(), kind: z.string(), status: z.string(), detail: z.string(),
    latency_ms: z.number().nullable(), checked_at: isoDate,
  })),
  providers: z.array(z.object({
    name: z.string(), kind: z.literal("external_provider"), status: z.string(),
    probe: z.literal("not_run"), detail: z.string(),
  })),
  note: z.string(),
});

export const ZenoActivitySchema = z.object({
  generated_at: isoDate, window_hours: z.number().int().positive(),
  durable: z.object({
    source: z.string(),
    messages_total: z.number().int().nonnegative(), ai_relayed_total: z.number().int().nonnegative(),
    agent_initiated_total: z.number().int().nonnegative(), messages_current: z.number().int().nonnegative(),
    messages_previous: z.number().int().nonnegative(), ai_relayed_current: z.number().int().nonnegative(),
    ai_relayed_previous: z.number().int().nonnegative(), zeno_audit_events_total: z.number().int().nonnegative(),
    zeno_audit_events_current: z.number().int().nonnegative(), zeno_last_audit_at: isoDate,
    zeno_audit_actions: countMap,
  }),
  process_local: z.object({
    ai_savings: AiSavingsSchema, event_metrics_total: z.number().int().nonnegative(),
    event_metrics_by_type: countMap, scope: z.literal("process_local"), durability: z.literal("none"), note: z.string(),
  }),
  not_instrumented: z.array(z.object({ metric: z.string(), reason: z.string() })),
});

// ── Service Communications contracts ──────────────────────────────────────────

const communicationTimestamp = z.string().datetime({ offset: true });
const nullableCommunicationTimestamp = communicationTimestamp.nullable();
const communicationCount = z.number().int().nonnegative();

function statusCountMap<T extends string>(allowed: readonly T[]) {
  const allowedSet = new Set<string>(allowed);
  return z.record(z.string(), communicationCount).superRefine((value, context) => {
    for (const key of Object.keys(value)) {
      if (!allowedSet.has(key)) {
        context.addIssue({
          code: z.ZodIssueCode.custom,
          path: [key],
          message: `Unsupported status key: ${key}`,
        });
      }
    }
  });
}

export const AudienceKindSchema = z.enum(["all", "buyers", "sellers", "store_owners", "user_ids"]);
export type AudienceKind = z.infer<typeof AudienceKindSchema>;

export const AudienceInSchema = z.object({
  kind: AudienceKindSchema.default("all"),
  user_ids: z.array(z.string().min(1).max(64)).max(5000).default([]),
}).refine(
  (data) => {
    if (data.kind === "user_ids") return data.user_ids.length > 0;
    return data.user_ids.length === 0;
  },
  { message: "user_ids audience requires at least one user id; other kinds must not specify user_ids" }
);
export type AudienceIn = z.infer<typeof AudienceInSchema>;

export const AudiencePreviewInSchema = z.object({
  audience: AudienceInSchema,
}).strict();
export type AudiencePreviewIn = z.infer<typeof AudiencePreviewInSchema>;

export const AudiencePreviewOutSchema = z.object({
  kind: AudienceKindSchema,
  count: communicationCount,
  max_audience: communicationCount,
  allowed: z.boolean(),
});
export type AudiencePreviewOut = z.infer<typeof AudiencePreviewOutSchema>;

export const CommunicationTypeSchema = z.enum(["announcement", "maintenance", "incident", "product_update"]);
export type CommunicationType = z.infer<typeof CommunicationTypeSchema>;

export const CommunicationSeveritySchema = z.enum(["low", "normal", "high", "critical"]);
export type CommunicationSeverity = z.infer<typeof CommunicationSeveritySchema>;

export const CommunicationChannelSchema = z.enum(["in_app", "push"]);
export type CommunicationChannel = z.infer<typeof CommunicationChannelSchema>;

export const CommunicationStatusSchema = z.enum([
  "draft", "scheduled", "publishing", "published", "completed", "cancelled", "failed",
]);
export type CommunicationStatus = z.infer<typeof CommunicationStatusSchema>;

export const RecipientStatusSchema = z.enum([
  "queued", "sending", "provider_accepted", "delivered", "failed", "retry_scheduled",
]);
export type RecipientStatus = z.infer<typeof RecipientStatusSchema>;

export const FailureCategorySchema = z.enum([
  "invalid_token",
  "push_not_configured",
  "provider_error",
  "provider_transient",
  "invalid_message",
  "provider_timeout",
  "provider_exception",
  "lease_check_failed",
  "claim_lost",
  "no_device",
  "retry_exhausted",
  "partial_failure",
  "communication_missing",
  "communication_expired",
]);
export type FailureCategory = z.infer<typeof FailureCategorySchema>;

export function isValidDeepLink(value: string | null | undefined): boolean {
  if (!value || value.trim() === "") return true;
  if (value.length > 512) return false;
  try {
    const url = new URL(value);
    if (url.username || url.password) return false;
    if (url.protocol === "https:") {
      return url.hostname === "broka.co.ke" || url.hostname === "www.broka.co.ke";
    }
    if (url.protocol === "broka:") {
      const host = (url.hostname || url.host).toLowerCase();
      return ["app", "store", "listing", "deal", "communications"].includes(host);
    }
    return false;
  } catch {
    if (value.startsWith("broka://")) {
      const rest = value.slice("broka://".length).split("/")[0].split("?")[0].toLowerCase();
      return ["app", "store", "listing", "deal", "communications"].includes(rest);
    }
    return false;
  }
}

export const CommunicationCreateInSchema = z.object({
  title: z.string().trim().min(1, "Title is required").max(160, "Title must not exceed 160 characters"),
  body: z.string().trim().min(1, "Body is required").max(10000, "Body must not exceed 10000 characters"),
  communication_type: CommunicationTypeSchema,
  severity: CommunicationSeveritySchema.default("normal"),
  audience: AudienceInSchema,
  channels: z.array(CommunicationChannelSchema).min(1, "At least one channel is required").max(2).refine(
    (channels) => channels.includes("in_app"),
    { message: "in_app channel is required; push is optional" }
  ),
  deep_link: z.string().max(512).nullable().optional().refine(
    (val) => isValidDeepLink(val),
    { message: "deep_link must be an https://broka.co.ke or broka:// URL (app, store, listing, deal, communications)" }
  ),
  expires_at: communicationTimestamp.nullable().optional(),
}).strict().refine(
  (data) => {
    if (data.channels.includes("push")) {
      const encoder = new TextEncoder();
      let size = encoder.encode(data.title).length + encoder.encode(data.body).length;
      if (data.deep_link) size += encoder.encode(data.deep_link).length;
      if (size > 3600) return false;
    }
    return true;
  },
  { message: "Push title, body and deep_link must fit within 3600 UTF-8 bytes; use in_app only for longer text" }
);
export type CommunicationCreateIn = z.infer<typeof CommunicationCreateInSchema>;

export const CommunicationUpdateInSchema = z.object({
  expected_version: z.number().int().min(1).optional(),
  title: z.string().trim().min(1).max(160).optional(),
  body: z.string().trim().min(1).max(10000).optional(),
  communication_type: CommunicationTypeSchema.optional(),
  severity: CommunicationSeveritySchema.optional(),
  audience: AudienceInSchema.optional(),
  channels: z.array(CommunicationChannelSchema).min(1).max(2).optional().refine(
    (channels) => !channels || channels.includes("in_app"),
    { message: "in_app channel is required; push is optional" }
  ),
  deep_link: z.string().max(512).nullable().optional().refine(
    (val) => isValidDeepLink(val),
    { message: "deep_link must be an https://broka.co.ke or broka:// URL" }
  ),
  expires_at: communicationTimestamp.nullable().optional(),
}).strict().refine(
  (data) => {
    const keys = Object.keys(data).filter((k) => k !== "expected_version" && data[k as keyof typeof data] !== undefined);
    return keys.length > 0;
  },
  { message: "At least one editable field is required" }
);
export type CommunicationUpdateIn = z.infer<typeof CommunicationUpdateInSchema>;

export const ScheduleInSchema = z.object({
  scheduled_at: communicationTimestamp,
}).strict();
export type ScheduleIn = z.infer<typeof ScheduleInSchema>;

export const ReasonInSchema = z.object({
  reason: z.string().max(500, "Reason must not exceed 500 characters").optional().nullable(),
}).strict();
export type ReasonIn = z.infer<typeof ReasonInSchema>;

export const RetryInSchema = z.object({
  recipient_ids: z.array(z.string().min(1)).min(1, "At least one recipient id is required").max(500).optional().nullable(),
}).strict();
export type RetryIn = z.infer<typeof RetryInSchema>;

export const CommunicationOutSchema = z.object({
  id: z.string(),
  title: z.string(),
  body: z.string(),
  communication_type: CommunicationTypeSchema,
  severity: CommunicationSeveritySchema,
  status: CommunicationStatusSchema,
  audience: AudienceInSchema,
  channels: z.array(CommunicationChannelSchema).min(1).max(2),
  audience_count: z.number().int().nonnegative().nullable(),
  deep_link: nullableString,
  created_by_id: z.string(),
  updated_by_id: nullableString,
  version: z.number().int().positive(),
  created_at: communicationTimestamp,
  updated_at: communicationTimestamp,
  scheduled_at: nullableCommunicationTimestamp,
  published_at: nullableCommunicationTimestamp,
  completed_at: nullableCommunicationTimestamp,
  cancelled_at: nullableCommunicationTimestamp,
  expires_at: nullableCommunicationTimestamp,
  push_available: z.boolean(),
  warnings: z.array(z.string()).default([]),
});
export type CommunicationOut = z.infer<typeof CommunicationOutSchema>;

export const CommunicationListSchema = z.object({
  items: z.array(CommunicationOutSchema),
  total: communicationCount,
  limit: z.number().int().positive().max(200),
  offset: communicationCount,
});
export type CommunicationList = z.infer<typeof CommunicationListSchema>;

export const DeliverySummaryOutSchema = z.object({
  total_recipients: communicationCount,
  read_count: communicationCount,
  by_status: statusCountMap(RecipientStatusSchema.options),
  devices_by_status: statusCountMap(RecipientStatusSchema.options),
  provider_accepted: communicationCount,
  confirmed_delivered: communicationCount,
  failed: communicationCount,
  retry_scheduled: communicationCount,
  pending: communicationCount,
});
export type DeliverySummaryOut = z.infer<typeof DeliverySummaryOutSchema>;

export const CommunicationDetailSchema = z.object({
  communication: CommunicationOutSchema,
  delivery: DeliverySummaryOutSchema,
});
export type CommunicationDetail = z.infer<typeof CommunicationDetailSchema>;

export const RecipientOutSchema = z.object({
  id: z.string(),
  user_id: z.string(),
  status: RecipientStatusSchema,
  attempt_count: communicationCount,
  last_attempt_at: nullableCommunicationTimestamp,
  provider_message_id: nullableString,
  delivered_at: nullableCommunicationTimestamp,
  read_at: nullableCommunicationTimestamp,
  failure_category: FailureCategorySchema.nullable(),
  retry_eligible: z.boolean(),
  next_attempt_at: nullableCommunicationTimestamp,
});
export type RecipientOut = z.infer<typeof RecipientOutSchema>;

export const RecipientPageSchema = z.object({
  items: z.array(RecipientOutSchema),
  total: communicationCount,
  limit: z.number().int().positive().max(200),
  offset: communicationCount,
});
export type RecipientPage = z.infer<typeof RecipientPageSchema>;

export const CommunicationStatsSchema = z.object({
  communication_id: z.string(),
  status: CommunicationStatusSchema,
  audience_count: z.number().int().nonnegative().nullable(),
  delivery: DeliverySummaryOutSchema,
  generated_at: communicationTimestamp,
});
export type CommunicationStats = z.infer<typeof CommunicationStatsSchema>;

export const PublishOutSchema = z.object({
  communication: CommunicationOutSchema,
  accepted: z.boolean(),
});
export type PublishOut = z.infer<typeof PublishOutSchema>;

export const RetryOutSchema = z.object({
  retried: communicationCount,
  message: z.string(),
});
export type RetryOut = z.infer<typeof RetryOutSchema>;

const WorkerLastPassSchema = z.object({
  last_pass_at: nullableCommunicationTimestamp,
  last_pass_seconds: z.number().nonnegative(),
  communications_claimed: communicationCount,
  communications_published: communicationCount,
  recipients_resolved: communicationCount,
  recipients_claimed: communicationCount,
  messages_attempted: communicationCount,
  provider_accepted: communicationCount,
  confirmed_delivered: communicationCount,
  failures: communicationCount,
  retries_scheduled: communicationCount,
  retries_exhausted: communicationCount,
});

export const WorkerRuntimeSchema = z.object({
  mode: z.literal("database_scheduled_loop"),
  sweep_seconds: z.number().nonnegative(),
  claim_seconds: z.number().nonnegative(),
  recipient_batch: communicationCount,
  provider_concurrency: communicationCount,
  provider_timeout_seconds: z.number().nonnegative(),
  retention_days: communicationCount,
  last_pass: WorkerLastPassSchema,
});
export type WorkerRuntime = z.infer<typeof WorkerRuntimeSchema>;

export const WorkerDiagnosticsSchema = z.object({
  generated_at: communicationTimestamp,
  worker: WorkerRuntimeSchema,
  backlog: z.object({
    communications: statusCountMap(CommunicationStatusSchema.options),
    recipients: statusCountMap(RecipientStatusSchema.options),
    pending_recipients: communicationCount,
  }),
});
export type WorkerDiagnostics = z.infer<typeof WorkerDiagnosticsSchema>;

// ── Admin Alert Centre contracts ────────────────────────────────────────────

export const AlertSeveritySchema = z.enum(["critical", "high", "medium", "low", "info"]);
export type AlertSeverity = z.infer<typeof AlertSeveritySchema>;

export const AlertStatusSchema = z.enum(["open", "acknowledged", "resolved"]);
export type AlertStatus = z.infer<typeof AlertStatusSchema>;
export const AlertSchema = z.object({
  id: z.number().int(),
  kind: z.string(),
  severity: AlertSeveritySchema,
  title: z.string(),
  body: z.string().nullable().optional(),
  href: z.string().nullable().optional(),
  status: AlertStatusSchema,
  created_at: z.string().nullable(),
  acknowledged_at: z.string().nullable().optional(),
  acknowledged_by: z.string().nullable().optional(),
  resolved_at: z.string().nullable().optional(),
  meta: z.record(z.string(), z.unknown()).nullable().optional(),
  // Phase 4 (spec 4.6) fields — optional so pre-Phase-4 payloads and test
  // fixtures without them still validate; the upgraded API always sends them.
  source: z.string().optional(),
  first_detected_at: z.string().nullable().optional(),
  last_detected_at: z.string().nullable().optional(),
  occurrence_count: z.number().int().nonnegative().optional(),
  assigned_to: z.string().nullable().optional(),
  assigned_to_name: z.string().nullable().optional(),
  resolution_notes: z.string().nullable().optional(),
  escalated_at: z.string().nullable().optional(),
});
export type AdminAlert = z.infer<typeof AlertSchema>;

export const AlertListResponseSchema = z.object({
  items: z.array(AlertSchema),
  total: z.number().int().nonnegative(),
  unread: z.number().int().nonnegative(),
});
export type AlertListResponse = z.infer<typeof AlertListResponseSchema>;

export const AlertAcknowledgeInSchema = z.object({
  reason: z.string().max(500, "Reason must not exceed 500 characters").optional().nullable(),
}).strict();
export type AlertAcknowledgeIn = z.infer<typeof AlertAcknowledgeInSchema>;

export const AlertCreateInSchema = z.object({
  kind: z.string().trim().min(1, "Kind is required").max(120),
  severity: AlertSeveritySchema,
  title: z.string().trim().min(1, "Title is required").max(200),
  body: z.string().trim().max(10000).optional().nullable(),
  href: z.string().max(512).optional().nullable(),
}).strict();
export type AlertCreateIn = z.infer<typeof AlertCreateInSchema>;

export const AlertStatsSchema = z.object({ unread: z.number().int().nonnegative() });
export type AlertStats = z.infer<typeof AlertStatsSchema>;

// ── Revenue / timeseries contracts (shared proxy registration) ──────────────
// The parallel revenue agent owns lib/api/revenue.ts as the UI-facing copy;
// these registrations are the proxy-validated source of truth so the server
// boundary validates the same shapes.

const RevenueBucketSchema = z.enum(["day", "week", "month"]);
export type RevenueBucket = z.infer<typeof RevenueBucketSchema>;

export const RevenueResponseSchema = z.object({
  currency: z.string().default("KES"),
  from: z.string(),
  to: z.string(),
  bucket: RevenueBucketSchema,
  income: z.object({
    total_minor: z.number(),
    streams: z.array(z.object({
      key: z.string(), label: z.string(), amount_minor: z.number(), count: z.number(),
    })),
  }),
  costs: z.object({
    total_minor: z.number(),
    estimated_minor: z.number(),
    kinds: z.array(z.object({
      key: z.string(), label: z.string(), amount_minor: z.number(), count: z.number(), estimated: z.boolean(),
    })),
  }),
  profit_minor: z.number(),
  margin_pct: z.number(),
  series: z.array(z.object({
    bucket_start: z.string(), income_minor: z.number(), costs_minor: z.number(), profit_minor: z.number(),
  })),
  notes: z.array(z.string()),
});
export type RevenueResponse = z.infer<typeof RevenueResponseSchema>;

// `v` is null for a bucket the system did not measure (active_users before
// tracking began). Never render null as zero.
export const TimeseriesResponseSchema = z.object({
  from: z.string(),
  to: z.string(),
  bucket: z.string(),
  coverage: z.object({ active_users_started_on: z.string().nullable() }).optional(),
  series: z.record(z.string(), z.array(z.object({ t: z.string(), v: z.number().nullable() }))),
});
export type TimeseriesResponse = z.infer<typeof TimeseriesResponseSchema>;

// ── Signed-in sessions and foreground activity (backend api/domains/admin/activity.py)

const ActivityCountsSchema = z.object({ last_5m: z.number(), last_15m: z.number(), last_60m: z.number() });
const ActivityPercentSchema = z.object({ last_5m: z.number().nullable(), last_15m: z.number().nullable(), last_60m: z.number().nullable() });

export const ActivityLiveSchema = z.object({
  generated_at: z.string(),
  presence_window_seconds: z.number(),
  active_users_now: z.number(),
  active_sessions_now: z.number(),
  active_users: ActivityCountsSchema,
  registered_users: z.number(),
  active_user_percentage: ActivityPercentSchema,
  peak_concurrent_users_24h: z.object({
    value: z.number().nullable(),
    sampled_at: z.string().nullable(),
    sample_interval_seconds: z.number(),
    samples_in_window: z.number(),
  }),
  coverage_started_on: z.string().nullable(),
});
export type ActivityLive = z.infer<typeof ActivityLiveSchema>;

export const ActivityEngagementSchema = z.object({
  from: z.string(),
  to: z.string(),
  as_of_date: z.string(),
  dau: z.number(),
  wau: z.number(),
  mau: z.number(),
  dau_mau_ratio: z.number().nullable(),
  active_users_in_range: z.number(),
  eligible_registered_users: z.number(),
  active_user_percentage: z.number().nullable(),
  new_active_users: z.number(),
  returning_active_users: z.number(),
  sessions_started_in_range: z.number(),
  closed_sessions_in_range: z.number(),
  average_session_foreground_seconds: z.number().nullable(),
  median_session_foreground_seconds: z.number().nullable(),
  median_sample_truncated: z.boolean(),
  average_daily_active_seconds_per_user: z.number().nullable(),
  coverage_started_on: z.string().nullable(),
});
export type ActivityEngagement = z.infer<typeof ActivityEngagementSchema>;

export const ActivityRetentionSchema = z.object({
  from: z.string(),
  to: z.string(),
  horizons_days: z.array(z.number()),
  cohorts: z.array(z.object({
    cohort_date: z.string(),
    registered: z.number(),
    d1_retained: z.number().nullable(),
    d1_pct: z.number().nullable(),
    d7_retained: z.number().nullable(),
    d7_pct: z.number().nullable(),
    d30_retained: z.number().nullable(),
    d30_pct: z.number().nullable(),
  })),
  coverage_started_on: z.string().nullable(),
});
export type ActivityRetention = z.infer<typeof ActivityRetentionSchema>;

export const ActivityUsersSchema = z.array(z.object({
  id: z.string(),
  name: z.string().nullable(),
  account_type: z.string().nullable(),
  registered_at: z.string().nullable(),
  last_seen: z.string().nullable(),
  is_online: z.boolean(),
  presence_label: z.string(),
  listings: z.number(),
  sessions_30d: z.number(),
  active_days_30d: z.number(),
  foreground_seconds_30d: z.number(),
  is_flagged: z.boolean(),
  is_admin: z.boolean(),
  trust_score: z.number(),
}));
export type ActivityUserRow = z.infer<typeof ActivityUsersSchema>[number];

// ── Account restriction and suspension (backend api/domains/admin/moderation.py)

export const AccountStatusValues = ["active", "restricted", "suspended"] as const;
export const SuspensionDurations = ["24h", "7d", "30d", "permanent"] as const;

export const AccountStatusStateSchema = z.object({
  user_id: z.string(),
  status: z.enum(AccountStatusValues),
  suspended_until: z.string().nullable(),
  status_reason: z.string().nullable(),
  status_changed_at: z.string().nullable(),
  status_changed_by: z.string().nullable(),
  status_version: z.number(),
});
export type AccountStatusState = z.infer<typeof AccountStatusStateSchema>;

export const AccountModerationEventSchema = z.object({
  id: z.string(),
  action: z.string(),
  from_status: z.string(),
  to_status: z.string(),
  suspended_until: z.string().nullable(),
  reason: z.string(),
  notes: z.string().nullable(),
  evidence_refs: z.string().nullable(),
  actor_id: z.string(),
  request_id: z.string().nullable(),
  created_at: z.string(),
});
export type AccountModerationEvent = z.infer<typeof AccountModerationEventSchema>;

export const UserModerationSchema = AccountStatusStateSchema.extend({
  history: z.array(AccountModerationEventSchema),
});
export type UserModeration = z.infer<typeof UserModerationSchema>;

// ── Command Center (backend api/core/command_center.py) ─────────────────────
// unit, kind and good stay plain strings: a unit added later renders as a
// count instead of failing the whole page's contract.

export const CommandMetricSchema = z.object({
  key: z.string(),
  label: z.string(),
  kind: z.string(),
  unit: z.string(),
  good: z.string(),
  value: z.number().nullable(),
  previous: z.number().nullable(),
  delta: z.number().nullable(),
  change_pct: z.number().nullable(),
  definition: z.string(),
  caption: z.string().nullable(),
  href: z.string().nullable(),
  available: z.boolean(),
  unavailable_reason: z.string().nullable(),
});
export type CommandMetric = z.infer<typeof CommandMetricSchema>;

export const CommandGroupSchema = z.object({
  key: z.string(),
  title: z.string(),
  metrics: z.array(CommandMetricSchema),
});
export type CommandGroup = z.infer<typeof CommandGroupSchema>;

export const CommandCenterSchema = z.object({
  generated_at: z.string(),
  window: z.object({
    days: z.number(),
    from: z.string(),
    to: z.string(),
    previous_from: z.string(),
    previous_to: z.string(),
  }),
  staff_excluded: z.boolean(),
  activity_coverage_started_on: z.string().nullable(),
  groups: z.array(CommandGroupSchema),
  decisions: InsightsResponseSchema,
  pulse: PulseSchema,
});
export type CommandCenter = z.infer<typeof CommandCenterSchema>;

// The body the browser may send. Strict: nothing beyond these fields reaches the backend.
export const AccountStatusChangeInSchema = z.object({
  reason: z.string().min(3).max(500),
  notes: z.string().max(2000).optional(),
  expected_version: z.number().int().min(0),
  duration: z.enum(SuspensionDurations).optional(),
  evidence_refs: z.array(z.string().min(1).max(200)).max(20).optional(),
}).strict();
export type AccountStatusChangeIn = z.infer<typeof AccountStatusChangeInSchema>;

export const ActivityUserProfileSchema = z.object({
  generated_at: z.string(),
  user: z.object({
    id: z.string(),
    name: z.string().nullable(),
    account_type: z.string().nullable(),
    is_flagged: z.boolean(),
    is_admin: z.boolean(),
    registered_at: z.string().nullable(),
    last_seen: z.string().nullable(),
    is_online: z.boolean(),
    presence_label: z.string(),
  }),
  totals: z.object({
    sessions: z.number(),
    foreground_seconds: z.number(),
    first_session_at: z.string().nullable(),
    last_active_at: z.string().nullable(),
    active_days: z.number(),
    first_active_on: z.string().nullable(),
  }),
  last_30_days: z.object({ active_days: z.number(), foreground_seconds: z.number() }),
  recent_sessions: z.array(z.object({
    id: z.string(),
    started_at: z.string().nullable(),
    last_active_at: z.string().nullable(),
    ended_at: z.string().nullable(),
    end_reason: z.string().nullable(),
    foreground_seconds: z.number(),
    is_open: z.boolean(),
  })),
  daily: z.array(z.object({
    date: z.string(),
    foreground_seconds: z.number(),
    first_active_at: z.string().nullable(),
    last_active_at: z.string().nullable(),
  })),
});
export type ActivityUserProfile = z.infer<typeof ActivityUserProfileSchema>;

// ── Production service-cost API (verified against backend/api/domains/service_costs/router.py)

const productionCostCurrency = z.string().regex(/^[A-Z]{3}$/);
const productionCostCurrencyOrMulti = z.union([productionCostCurrency, z.literal("MULTI")]);
const nullableMinorAmount = z.number().int().nonnegative().nullable();
const costTimestamp = z.string().datetime({ offset: true });
const costPeriodSchema = z.object({ start: costTimestamp, end: costTimestamp });

const costTotalsByCurrencySchema = z.object({
  currency: productionCostCurrency,
  effective_cost_minor: z.number().int().nonnegative(),
  actual_cost_minor: z.number().int().nonnegative(),
  estimated_cost_minor: z.number().int().nonnegative(),
  manually_entered_cost_minor: z.number().int().nonnegative(),
  adjusted_cost_minor: z.number().int().nonnegative(),
  maximum_estimated_cost_minor: z.number().int().nonnegative(),
  services_with_cost: z.number().int().nonnegative(),
  unpriced_services: z.number().int().nonnegative(),
});

export const ProductionCostServiceSchema = z.object({
  service_key: z.string().min(1).max(64),
  service_name: z.string().min(1).max(120),
  provider: nullableString,
  category: z.string().min(1),
  usage_unit: nullableString,
  pricing_model: z.string(),
  billable: z.boolean(),
  active: z.boolean(),
  currency: productionCostCurrencyOrMulti,
  default_confidence: z.string(),
  maximum_estimated_cost_minor: nullableMinorAmount,
  notes: nullableString,
  reporting_period: costPeriodSchema,
  requests_total: z.number().int().nonnegative(),
  requests_success: z.number().int().nonnegative(),
  requests_failed: z.number().int().nonnegative(),
  requests_accepted: z.number().int().nonnegative(),
  usage_quantity: z.number().nonnegative(),
  successful_quantity: z.number().nonnegative(),
  failed_quantity: z.number().nonnegative(),
  accepted_quantity: z.number().nonnegative(),
  input_tokens: z.number().int().nonnegative(),
  output_tokens: z.number().int().nonnegative(),
  total_tokens: z.number().int().nonnegative(),
  actual_cost_minor: nullableMinorAmount,
  estimated_cost_minor: nullableMinorAmount,
  entry_estimated_cost_minor: nullableMinorAmount,
  usage_estimated_cost_minor: nullableMinorAmount,
  manually_entered_cost_minor: nullableMinorAmount,
  adjusted_cost_minor: nullableMinorAmount,
  effective_cost_minor: nullableMinorAmount,
  effective_currency: productionCostCurrency.nullable(),
  cost_source: z.string(),
  confidence: z.string(),
  cost_status: z.string(),
  unpriced_events: z.number().int().nonnegative(),
  priced_events: z.number().int().nonnegative(),
  has_usage: z.boolean(),
  has_cost_information: z.boolean(),
});
export type ProductionCostService = z.infer<typeof ProductionCostServiceSchema>;

export const ProductionCostsResponseSchema = z.object({
  currency: productionCostCurrencyOrMulti,
  currencies: z.array(productionCostCurrency),
  reporting_period: costPeriodSchema,
  generated_at: costTimestamp,
  totals_by_currency: z.array(costTotalsByCurrencySchema),
  services: z.array(ProductionCostServiceSchema),
});
export type ProductionCostsResponse = z.infer<typeof ProductionCostsResponseSchema>;

export const ProductionCostSummarySchema = z.object({
  reporting_period: costPeriodSchema,
  generated_at: costTimestamp,
  currency: productionCostCurrencyOrMulti,
  currencies: z.array(productionCostCurrency),
  totals_by_currency: z.array(costTotalsByCurrencySchema),
  by_category: z.array(z.object({
    category: z.string(), currency: productionCostCurrency,
    effective_cost_minor: z.number().int().nonnegative(),
    services: z.number().int().nonnegative(),
  })),
  by_cost_source: z.array(z.object({
    cost_source: z.string(), currency: productionCostCurrency,
    effective_cost_minor: z.number().int().nonnegative(),
    services: z.number().int().nonnegative(),
  })),
  usage: z.object({
    requests_total: z.number().int().nonnegative(),
    requests_success: z.number().int().nonnegative(),
    requests_failed: z.number().int().nonnegative(),
    input_tokens: z.number().int().nonnegative(),
    output_tokens: z.number().int().nonnegative(),
    images: z.number().int().nonnegative(),
    sms_segments: z.number().int().nonnegative(),
    emails: z.number().int().nonnegative(),
  }),
  services_total: z.number().int().nonnegative(),
  services_with_cost: z.number().int().nonnegative(),
  unpriced_services: z.array(z.string()),
  notes: z.array(z.string()),
});
export type ProductionCostSummary = z.infer<typeof ProductionCostSummarySchema>;

export const ProductionCostUsageEventSchema = z.object({
  id: z.number().int().positive(),
  service_key: nullableString,
  service_name: nullableString,
  provider: nullableString,
  operation_type: z.string(),
  status: z.string(),
  provider_reference: nullableString,
  operation_id: nullableString,
  quantity: z.number().int().nonnegative().nullable(),
  usage_unit: nullableString,
  input_tokens: z.number().int().nonnegative().nullable(),
  output_tokens: z.number().int().nonnegative().nullable(),
  unit_price_minor: nullableMinorAmount,
  estimated_cost_minor: nullableMinorAmount,
  currency: productionCostCurrency.nullable(),
  cost_basis: z.string(),
  confidence: z.string(),
  occurred_at: costTimestamp,
  reporting_period_start: costTimestamp,
  metadata: z.record(z.string(), z.unknown()),
});
export const ProductionCostUsageResponseSchema = z.object({
  reporting_period: costPeriodSchema,
  events: z.array(ProductionCostUsageEventSchema),
  limit: z.number().int().positive(),
  offset: z.number().int().nonnegative(),
  note: z.string(),
});
export type ProductionCostUsageEvent = z.infer<typeof ProductionCostUsageEventSchema>;
export type ProductionCostUsageResponse = z.infer<typeof ProductionCostUsageResponseSchema>;

export const ProductionCostEntrySchema = z.object({
  id: z.number().int().positive(),
  service_key: z.string(),
  service_name: z.string(),
  period_start: costTimestamp,
  period_end: costTimestamp,
  actual_cost_minor: nullableMinorAmount,
  estimated_cost_minor: nullableMinorAmount,
  manually_entered_cost_minor: nullableMinorAmount,
  currency: productionCostCurrency,
  cost_source: z.string(),
  confidence: z.string(),
  notes: nullableString,
  invoice_reference: nullableString,
  entered_by: nullableString,
  created_at: costTimestamp,
  updated_at: costTimestamp,
});
export const ProductionCostEntriesResponseSchema = z.object({
  reporting_period: costPeriodSchema,
  entries: z.array(ProductionCostEntrySchema),
  limit: z.number().int().positive(),
  offset: z.number().int().nonnegative(),
});
export type ProductionCostEntry = z.infer<typeof ProductionCostEntrySchema>;

export const ProductionCostAdjustmentSchema = z.object({
  id: z.number().int().positive(),
  service_key: z.string(),
  service_name: z.string(),
  entry_id: z.number().int().positive().nullable(),
  period_start: costTimestamp,
  period_end: costTimestamp,
  original_estimate_minor: nullableMinorAmount,
  adjusted_amount_minor: z.number().int().nonnegative(),
  currency: productionCostCurrency,
  reason: nullableString,
  adjusted_by: z.string(),
  created_at: costTimestamp,
});
export const ProductionCostAdjustmentsResponseSchema = z.object({
  reporting_period: costPeriodSchema,
  adjustments: z.array(ProductionCostAdjustmentSchema),
  limit: z.number().int().positive(),
  offset: z.number().int().nonnegative(),
});
export type ProductionCostAdjustment = z.infer<typeof ProductionCostAdjustmentSchema>;

export const ProductionCostPricingSchema = z.object({
  id: z.number().int().positive(),
  service_key: z.string(),
  service_name: z.string(),
  pricing_unit: z.string(),
  unit_price_minor: z.number().int().nonnegative(),
  currency: productionCostCurrency,
  effective_from: costTimestamp,
  effective_until: costTimestamp.nullable(),
  pricing_source: z.string(),
  confidence: z.string(),
  created_by: nullableString,
  created_at: costTimestamp,
});
export const ProductionCostPricingResponseSchema = z.object({
  pricing: z.array(ProductionCostPricingSchema),
  limit: z.number().int().positive(),
  offset: z.number().int().nonnegative(),
});
export type ProductionCostPricing = z.infer<typeof ProductionCostPricingSchema>;

export const ProductionCostEntryInSchema = z.object({
  service_key: z.string().trim().min(1).max(64),
  period_start: costTimestamp,
  period_end: costTimestamp,
  currency: productionCostCurrency,
  actual_cost_minor: z.number().int().nonnegative().nullable().optional(),
  estimated_cost_minor: z.number().int().nonnegative().nullable().optional(),
  manually_entered_cost_minor: z.number().int().nonnegative().nullable().optional(),
  notes: z.string().max(2000).nullable().optional(),
  invoice_reference: z.string().max(160).nullable().optional(),
}).strict().refine((value) => Date.parse(value.period_end) > Date.parse(value.period_start), {
  message: "The reporting period end must be after its start.",
}).refine((value) =>
  value.actual_cost_minor != null ||
  value.estimated_cost_minor != null ||
  value.manually_entered_cost_minor != null,
{ message: "Enter an actual, estimated or manual amount." });
export type ProductionCostEntryInput = z.infer<typeof ProductionCostEntryInSchema>;

export const ProductionCostEntryPatchSchema = z.object({
  actual_cost_minor: z.number().int().nonnegative().nullable().optional(),
  estimated_cost_minor: z.number().int().nonnegative().nullable().optional(),
  manually_entered_cost_minor: z.number().int().nonnegative().nullable().optional(),
  currency: productionCostCurrency.nullable().optional(),
  notes: z.string().max(2000).nullable().optional(),
  invoice_reference: z.string().max(160).nullable().optional(),
  reason: z.string().max(1000).nullable().optional(),
  clear_manual: z.boolean().optional(),
}).strict();
export type ProductionCostEntryPatch = z.infer<typeof ProductionCostEntryPatchSchema>;
export const ProductionCostEntryMutationResponseSchema = z.object({ entry: ProductionCostEntrySchema });

export const ProductionCostPricingInSchema = z.object({
  service_key: z.string().trim().min(1).max(64),
  pricing_unit: z.string().trim().min(1).max(40),
  unit_price_minor: z.number().int().nonnegative(),
  currency: productionCostCurrency,
  effective_from: costTimestamp,
  effective_until: costTimestamp.nullable().optional(),
  pricing_source: z.string().trim().min(1).max(160),
  confidence: z.string().default("estimated"),
}).strict().refine(
  (value) => value.effective_until == null || Date.parse(value.effective_until) > Date.parse(value.effective_from),
  { message: "The price end must be after its effective start." },
);
export const ProductionCostPricingPatchSchema = z.object({
  unit_price_minor: z.number().int().nonnegative().nullable().optional(),
  effective_until: costTimestamp.nullable().optional(),
  pricing_source: z.string().max(160).nullable().optional(),
  confidence: z.string().nullable().optional(),
  reason: z.string().max(1000).nullable().optional(),
}).strict();
export const ProductionCostPricingMutationResponseSchema = z.object({ pricing: ProductionCostPricingSchema });

// ── Loose single-object detail contracts ────────────────────────────────────
// Listing/dispute/store detail mirrors the list-item shape plus backend-owned
// extra fields. Validate loosely so minor backend drift does not 502 the page.

const looseRecord = z.record(z.string(), z.unknown());

export const AdminListingDetailSchema = looseRecord;
export const AdminDisputeDetailSchema = looseRecord;
export const AdminStoreDetailSchema = looseRecord;

// ── Resource schema registry ──────────────────────────────────────────────────

export const AdminResourceSchemas = {
  summary: AdminSummarySchema, users: AdminUsersSchema, aiSavings: AiSavingsSchema, ledgerIntegrity: LedgerIntegritySchema,
  auditLogs: AuditLogsSchema, fraudEvents: FraudEventsSchema, transactions: TransactionsSchema, workflowVersions: WorkflowVersionsSchema,
  eventMetrics: EventMetricsSchema, eventCatalog: EventCatalogSchema, econfirmDiagnostics: EconfirmDiagnosticsSchema, clientIpDiagnostics: ClientIpDiagnosticsSchema, health: HealthSchema,
  opsSnapshot: OpsSnapshotSchema, deals: AdminDealsSchema, listings: AdminListingsSchema, stores: AdminStoresSchema,
  disputes: AdminDisputesSchema, payments: AdminPaymentsSchema, financeIntegrity: FinanceIntegritySchema,
  serviceHealth: ServiceHealthSchema, zenoActivity: ZenoActivitySchema, userDetail: AdminUserDetailSchema, dealDetail: AdminDealDetailSchema,
  communications: CommunicationListSchema, workerDiagnostics: WorkerDiagnosticsSchema, communicationDetail: CommunicationDetailSchema,
  notifications: NotificationListSchema, notificationSenders: NotificationSenderListSchema, notificationDetail: NotificationBroadcastSchema,
  notificationConfig: NotificationConfigSchema, notificationRecipients: NotificationRecipientsSchema,
  communicationRecipients: RecipientPageSchema, communicationStats: CommunicationStatsSchema,
  alerts: AlertListResponseSchema, revenue: RevenueResponseSchema, timeseries: TimeseriesResponseSchema,
  activityLive: ActivityLiveSchema, activityEngagement: ActivityEngagementSchema,
  activityRetention: ActivityRetentionSchema, activityUsers: ActivityUsersSchema,
  activityUserProfile: ActivityUserProfileSchema,
  userModeration: UserModerationSchema,
  commandCenter: CommandCenterSchema,
  productionCosts: ProductionCostsResponseSchema,
  productionCostSummary: ProductionCostSummarySchema,
  productionCostUsage: ProductionCostUsageResponseSchema,
  productionCostEntries: ProductionCostEntriesResponseSchema,
  productionCostAdjustments: ProductionCostAdjustmentsResponseSchema,
  productionCostPricing: ProductionCostPricingResponseSchema,
  listingDetail: AdminListingDetailSchema, disputeDetail: AdminDisputeDetailSchema, storeDetail: AdminStoreDetailSchema,
  intelligencePulse: PulseSchema,
  intelligenceInsights: InsightsResponseSchema,
  intelligenceCategories: CategoriesResponseSchema,
  intelligenceGeography: GeographyResponseSchema,
  intelligenceFunnel: FunnelResponseSchema,
  intelligenceCohorts: CohortsResponseSchema,
  intelligenceSellers: SellersResponseSchema,
  marketRankings: MarketRankingsSchema,
  marketPerformance: MarketPerformanceSchema,
  marketDemand: MarketDemandSchema,
  marketAnomalies: MarketAnomaliesSchema,
  marketOverview: MarketOverviewSchema,
  marketModels: MarketModelsSchema,
  marketListingDetail: MarketListingDetailSchema,
  operations: OperationsSchema,
  operationsAnomalies: OperationsAnomaliesSchema,
  reportBuilderCatalog: CatalogSchema,
  reportBuilderRuns: RunListSchema,
  reportBuilderDefinitions: DefinitionListSchema,
  reportBuilderRunDetail: RunDetailSchema,
  reports: ReportListSchema,
  reportPreview: ReportDetailSchema,
  reportDetail: ReportDetailSchema,
  feedback: FeedbackPageSchema,
  feedbackStats: FeedbackStatsSchema,
  feedbackDetail: FeedbackDetailSchema,
  zenoStatus: ZenoStatusSchema,
  zenoBriefing: ZenoBriefingSchema,
  zenoConversations: ZenoConversationListSchema,
  zenoConversationDetail: ZenoConversationDetailSchema,
  adminAuthStatus: AdminAuthStatusSchema,
  adminAuthSessions: AdminSessionsSchema,
  governanceAdministrators: GovernanceAdministratorsSchema,
  governanceRoles: GovernanceRolesSchema,
  governancePermissionsCatalog: GovernancePermissionCatalogSchema,
  governanceSecuritySettings: GovernanceSecuritySettingsSchema,
  governanceApprovals: GovernanceApprovalsSchema,
  marketplaceStores: MarketplaceStoresResponseSchema,
  marketplaceStoreDetail: MarketplaceStoreDetailResponseSchema,
  marketplaceListings: MarketplaceListingsResponseSchema,
  marketplaceListingDetail: MarketplaceListingDetailResponseSchema,
  marketplaceFeatured: FeaturedListResponseSchema,
  marketplaceOrders: MarketplaceOrdersResponseSchema,
  marketplaceOrderDetail: MarketplaceOrderDetailSchema,
  marketplaceRepeatOffenders: RepeatOffendersResponseSchema,
  marketplaceInvestigate: InvestigateSearchResponseSchema,
  escrowProviders: EscrowProvidersListResponseSchema,
  escrowProviderDetail: EscrowProviderAdminSchema,
  adminGlobalSearch: AdminSearchResponseSchema,
  governanceUiPreferences: UiPreferencesOutSchema,
  governancePlatformConfig: PlatformConfigOutSchema,
  governanceNotificationPrefs: NotificationPrefsOutSchema,
  intelligenceWorkspace: IntelligenceWorkspaceSchema,
  intelligenceHistorical: IntelligenceHistoricalSchema,
  integrationHealth: IntegrationHealthSchema,
  operationsJobs: OperationsJobsSchema,
  deliverySummary: DeliverySummarySchema,
  marketplaceConversations: MarketplaceConversationsSchema,
  marketplaceConversationThread: MarketplaceConversationThreadSchema,
} as const;

export type AdminResourcePayloads = { [K in keyof typeof AdminResourceSchemas]: z.infer<(typeof AdminResourceSchemas)[K]> };

export {
  AlertAssignInSchema,
  AlertEvaluationResultSchema,
  AlertResolveInSchema,
  DeliverySummarySchema,
  IntelligenceHistoricalSchema,
  IntelligenceWorkspaceSchema,
  IntegrationHealthSchema,
  MarketplaceConversationThreadSchema,
  MarketplaceConversationsSchema,
  OperationsJobsSchema,
  SnapshotCaptureOutSchema,
  type AlertAssignIn,
  type AlertEvaluationResult,
  type AlertResolveIn,
} from "@/lib/api/phase4-schemas";

export function parseAdminResource<K extends keyof typeof AdminResourceSchemas>(resource: K, payload: unknown): AdminResourcePayloads[K] {
  return AdminResourceSchemas[resource].parse(payload) as AdminResourcePayloads[K];
}

// is_admin is a boolean here, not literal(true): a valid non-admin account
// must reach asAdminIdentity's 403 ("not authorized"), not fail the contract
// and surface as a 502 "did not match the verified identity contract".
export const AuthMeSchema = z.object({
  id: z.string(), name: z.string(), email: nullableString, phone: nullableString, is_admin: z.boolean(), account_type: z.string(),
  is_verified: z.boolean(), trust_score: z.number(), trust_band: z.string(), is_flagged: z.boolean(), created_at: isoDate,
}).passthrough();

export const TokenEnvelopeSchema = z.object({ access_token: z.string().min(1), refresh_token: z.string().min(1).optional(), token_type: z.literal("bearer"), user_id: z.string().optional() }).passthrough();
