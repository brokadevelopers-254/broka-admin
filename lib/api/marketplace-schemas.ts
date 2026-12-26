import { z } from "zod";

// ── Store moderation ────────────────────────────────────────────────────────

export const StoreOwnerSummarySchema = z.object({
  id: z.string(),
  name: z.string().nullable().optional(),
  email: z.string().nullable().optional(),
  phone: z.string().nullable().optional(),
  account_status: z.string().nullable().optional(),
  is_flagged: z.boolean().optional(),
  trust_score: z.number().nullable().optional(),
}).passthrough();

export const MarketplaceStoreSummarySchema = z.object({
  id: z.string(),
  name: z.string(),
  slug: z.string(),
  store_type: z.string().nullable().optional(),
  category: z.string().nullable().optional(),
  county: z.string().nullable().optional(),
  subcounty: z.string().nullable().optional(),
  country: z.string().nullable().optional(),
  location_description: z.string().nullable().optional(),
  description: z.string().nullable().optional(),
  is_active: z.boolean(),
  accepting_orders: z.boolean(),
  rating: z.number().nullable().optional(),
  rating_reviews: z.number().int().optional(),
  created_at: z.string().nullable().optional(),
  updated_at: z.string().nullable().optional(),
  deleted_at: z.string().nullable().optional(),
  owner: StoreOwnerSummarySchema,
  admin_status: z.string(),
  suspended: z.boolean(),
  admin_status_reason: z.string().nullable().optional(),
  admin_suspended_until: z.string().nullable().optional(),
  admin_status_changed_at: z.string().nullable().optional(),
  admin_status_changed_by: z.string().nullable().optional(),
  admin_orders_paused: z.boolean(),
  admin_orders_pause_reason: z.string().nullable().optional(),
  admin_orders_paused_at: z.string().nullable().optional(),
  admin_orders_paused_by: z.string().nullable().optional(),
  moderation_version: z.number().int(),
  counts: z.object({
    listings: z.number().int(),
    active_listings: z.number().int(),
    orders: z.number().int(),
    open_orders: z.number().int(),
    completed_orders: z.number().int(),
    problem_orders: z.number().int().optional(),
    complaints: z.number().int(),
  }).passthrough(),
  last_order_at: z.string().nullable().optional(),
  last_listing_at: z.string().nullable().optional(),
  signals: z.array(z.string()),
  inactive: z.boolean(),
  suspicious: z.boolean(),
}).passthrough();

export type MarketplaceStoreSummary = z.infer<typeof MarketplaceStoreSummarySchema>;

export const MarketplaceStoresResponseSchema = z.object({
  items: z.array(MarketplaceStoreSummarySchema),
  total: z.number().int().nonnegative(),
  limit: z.number().int(),
  offset: z.number().int(),
  generated_at: z.string().nullable().optional(),
}).passthrough();

const ModerationEventSchema = z.object({
  id: z.string(),
  action: z.string(),
  reason: z.string(),
  notes: z.string().nullable().optional(),
  actor_id: z.string(),
  actor_name: z.string().nullable().optional(),
  version: z.number().int().optional(),
  created_at: z.string().nullable().optional(),
}).passthrough();

export const MarketplaceStoreDetailResponseSchema = z.object({
  store: MarketplaceStoreSummarySchema,
  performance: z.object({
    by_status: z.record(z.number()),
    total_orders: z.number().int(),
    completed_orders: z.number().int(),
    declined_orders: z.number().int().optional(),
    cancelled_orders: z.number().int().optional(),
    open_orders: z.number().int(),
    completed_total_minor: z.number().int().optional(),
    currency: z.string().optional(),
    note: z.string().optional(),
  }).passthrough(),
  recent_listings: z.array(z.object({
    id: z.string(), name: z.string(), price: z.number().nullable().optional(),
    status: z.string().nullable().optional(), category: z.string().nullable().optional(),
    views: z.number().int().optional(), is_featured: z.boolean().optional(),
    moderation_state: z.string(), created_at: z.string().nullable().optional(),
  }).passthrough()),
  complaints: z.array(z.object({
    id: z.string(), subject: z.string(), body: z.string().nullable().optional(),
    status: z.string(), severity: z.string().nullable().optional(),
    reporter_id: z.string().nullable().optional(),
    related_user_id: z.string().nullable().optional(),
    related_listing_id: z.string().nullable().optional(),
    created_at: z.string().nullable().optional(),
  }).passthrough()),
  moderation_history: z.array(ModerationEventSchema),
  generated_at: z.string().nullable().optional(),
}).passthrough();

export type MarketplaceStoreDetail = z.infer<typeof MarketplaceStoreDetailResponseSchema>;

export const StoreActionInSchema = z.object({
  action: z.enum(["suspend", "reinstate", "pause_orders", "resume_orders", "investigate", "note"]),
  reason: z.string().min(3).max(500),
  notes: z.string().max(2000).nullable().optional(),
  expected_version: z.number().int().min(1),
  suspended_until: z.string().datetime({ offset: true }).or(z.string().datetime()).nullable().optional(),
}).strict().superRefine((value, ctx) => {
  if (value.action === "suspend" || value.action === "pause_orders") {
    // reason required already; suspended_until only on suspend.
  }
  if (value.action !== "suspend" && value.suspended_until != null) {
    ctx.addIssue({ code: z.ZodIssueCode.custom, path: ["suspended_until"], message: "suspended_until is only valid when suspending." });
  }
});

export const StoreActionOutSchema = z.object({
  store: MarketplaceStoreSummarySchema,
  detail: MarketplaceStoreDetailResponseSchema.optional(),
  version: z.number().int(),
  approval_required: z.boolean().optional(),
}).passthrough();

// ── Listing administration & featured ───────────────────────────────────────

export const MarketplaceListingSummarySchema = z.object({
  id: z.string(),
  name: z.string(),
  description: z.string().nullable().optional(),
  category: z.string().nullable().optional(),
  subcategory_id: z.string().nullable().optional(),
  condition: z.string().nullable().optional(),
  price: z.number().nullable().optional(),
  price_unit: z.string().nullable().optional(),
  currency: z.string().optional(),
  status: z.string().nullable().optional(),
  listing_type: z.string().nullable().optional(),
  location_name: z.string().nullable().optional(),
  views: z.number().int().optional(),
  quantity: z.number().nullable().optional(),
  stock_reserved: z.number().int().optional(),
  is_featured: z.boolean(),
  featured_until: z.string().nullable().optional(),
  created_at: z.string().nullable().optional(),
  moderation_state: z.string(),
  admin_hidden: z.boolean(),
  admin_hidden_reason: z.string().nullable().optional(),
  restricted_until: z.string().nullable().optional(),
  restriction_reason: z.string().nullable().optional(),
  moderation_reason: z.string().nullable().optional(),
  moderation_version: z.number().int(),
  complaints_count: z.number().int().optional(),
  seller: z.object({
    id: z.string(), name: z.string().nullable().optional(), email: z.string().nullable().optional(),
    account_status: z.string().nullable().optional(), trust_score: z.number().nullable().optional(),
  }).passthrough(),
  store: z.object({
    id: z.string(), name: z.string().nullable().optional(), slug: z.string().nullable().optional(),
    admin_status: z.string().nullable().optional(),
  }).passthrough().nullable().optional(),
}).passthrough();

export type MarketplaceListingSummary = z.infer<typeof MarketplaceListingSummarySchema>;

export const MarketplaceListingsResponseSchema = z.object({
  items: z.array(MarketplaceListingSummarySchema),
  total: z.number().int().nonnegative(),
  limit: z.number().int(),
  offset: z.number().int(),
  generated_at: z.string().nullable().optional(),
}).passthrough();

export const FeaturedPlacementSchema = z.object({
  id: z.string(),
  listing_id: z.string(),
  starts_at: z.string(),
  expires_at: z.string(),
  reason: z.string(),
  status: z.string(),
  effective_status: z.string().optional(),
  created_by: z.string(),
  created_at: z.string().nullable().optional(),
  removed_by: z.string().nullable().optional(),
  removed_at: z.string().nullable().optional(),
  removal_reason: z.string().nullable().optional(),
  listing: z.object({
    id: z.string(), name: z.string().nullable().optional(), status: z.string().nullable().optional(),
    seller_id: z.string().nullable().optional(), store_id: z.string().nullable().optional(),
    is_featured: z.boolean().optional(), views: z.number().int().nullable().optional(),
  }).passthrough().optional(),
}).passthrough();

export type FeaturedPlacement = z.infer<typeof FeaturedPlacementSchema>;

export const MarketplaceListingDetailResponseSchema = z.object({
  listing: MarketplaceListingSummarySchema,
  seller: z.object({
    id: z.string(), name: z.string().nullable().optional(), email: z.string().nullable().optional(),
    phone: z.string().nullable().optional(), account_status: z.string().nullable().optional(),
    is_flagged: z.boolean().optional(),
  }).passthrough(),
  store: z.object({
    id: z.string(), name: z.string().nullable().optional(), slug: z.string().nullable().optional(),
    admin_status: z.string().nullable().optional(),
  }).passthrough().nullable().optional(),
  complaints: z.array(z.object({
    id: z.string(), subject: z.string(), body: z.string().nullable().optional(),
    status: z.string(), severity: z.string().nullable().optional(), created_at: z.string().nullable().optional(),
  }).passthrough()),
  moderation_history: z.array(ModerationEventSchema),
  modification_history: z.array(z.object({
    id: z.string(), action: z.string(), actor_id: z.string(), detail: z.string().nullable().optional(),
    created_at: z.string().nullable().optional(),
  }).passthrough()),
  featured_placements: z.array(FeaturedPlacementSchema),
  repeat_offender_signals: z.object({
    seller_moderated_listings_90d: z.number().int(),
    seller_complaints_total: z.number().int(),
    flagged_repeat_offender: z.boolean(),
  }),
  generated_at: z.string().nullable().optional(),
}).passthrough();

export type MarketplaceListingDetail = z.infer<typeof MarketplaceListingDetailResponseSchema>;

export const ListingActionInSchema = z.object({
  action: z.enum(["hide", "restrict", "restore", "note", "review_report"]),
  reason: z.string().min(3).max(500),
  notes: z.string().max(2000).nullable().optional(),
  expected_version: z.number().int().min(1),
  restricted_until: z.string().min(4).max(40).nullable().optional(),
}).strict().superRefine((value, ctx) => {
  if (value.action === "restrict" && !value.restricted_until) {
    ctx.addIssue({ code: z.ZodIssueCode.custom, path: ["restricted_until"], message: "Choose when the restriction ends." });
  }
  if (value.action !== "restrict" && value.restricted_until != null) {
    ctx.addIssue({ code: z.ZodIssueCode.custom, path: ["restricted_until"], message: "restricted_until only applies to restrict." });
  }
});

export const ListingActionOutSchema = z.object({
  listing: MarketplaceListingSummarySchema,
  detail: MarketplaceListingDetailResponseSchema.optional(),
  version: z.number().int(),
  approval_required: z.boolean().optional(),
}).passthrough();

export const FeaturedListResponseSchema = z.object({
  items: z.array(FeaturedPlacementSchema),
  total: z.number().int().nonnegative(),
  limit: z.number().int(),
  offset: z.number().int(),
  active_count: z.number().int().optional(),
  policy: z.string().optional(),
  generated_at: z.string().nullable().optional(),
}).passthrough();

export const FeaturedCreateInSchema = z.object({
  listing_id: z.string().min(1).max(64),
  starts_at: z.string().min(4).max(40).nullable().optional(),
  expires_at: z.string().min(4).max(40),
  reason: z.string().min(3).max(500),
}).strict();

export const FeaturedRemoveInSchema = z.object({
  reason: z.string().min(3).max(500),
}).strict();

export const FeaturedMutationOutSchema = z.object({
  placement: FeaturedPlacementSchema,
  approval_required: z.boolean().optional(),
}).passthrough();

export const RepeatOffendersResponseSchema = z.object({
  items: z.array(z.object({
    seller: z.object({
      id: z.string(), name: z.string().nullable().optional(), email: z.string().nullable().optional(),
      account_status: z.string().nullable().optional(), is_flagged: z.boolean().optional(),
    }).passthrough(),
    moderation_actions: z.number().int(),
    listings_affected: z.number().int(),
    complaints_against_user: z.number().int(),
    last_action_at: z.string().nullable().optional(),
  }).passthrough()),
  limit: z.number().int().optional(),
  offset: z.number().int().optional(),
  window_days: z.number().int().optional(),
  min_actions: z.number().int().optional(),
}).passthrough();

// ── Store orders control centre ─────────────────────────────────────────────

export const OrderInvestigationSummarySchema = z.object({
  state: z.string(),
  flagged: z.boolean(),
  flag_reason: z.string().nullable().optional(),
  flagged_at: z.string().nullable().optional(),
  escalated: z.boolean(),
  escalation_note: z.string().nullable().optional(),
  restriction_kind: z.string().nullable().optional(),
  restriction_reason: z.string().nullable().optional(),
  restricted_at: z.string().nullable().optional(),
  restriction_active: z.boolean().optional(),
  resolution: z.string().nullable().optional(),
  resolution_note: z.string().nullable().optional(),
  resolved_at: z.string().nullable().optional(),
  version: z.number().int(),
  updated_at: z.string().nullable().optional(),
}).passthrough();

export const MarketplaceOrderSummarySchema = z.object({
  id: z.string(),
  reference: z.string(),
  status: z.string(),
  status_label: z.string().nullable().optional(),
  revision: z.number().int().optional(),
  currency: z.string(),
  requested_subtotal_minor: z.number().int().optional(),
  total_minor: z.number().int().nullable().optional(),
  display_total_minor: z.number().int(),
  fulfilment: z.string(),
  store: z.object({ id: z.string(), name: z.string().nullable().optional(), slug: z.string().nullable().optional() }).passthrough(),
  buyer: z.object({ id: z.string(), name: z.string().nullable().optional() }).passthrough(),
  seller: z.object({ id: z.string(), name: z.string().nullable().optional() }).passthrough(),
  item_count: z.number().int(),
  item_units: z.number().int().optional(),
  payment_arrangement: z.string().nullable().optional(),
  payment_provider: z.string().nullable().optional(),
  problem_reported_at: z.string().nullable().optional(),
  payment_deadline_at: z.string().nullable().optional(),
  created_at: z.string().nullable().optional(),
  updated_at: z.string().nullable().optional(),
  investigation: OrderInvestigationSummarySchema.nullable().optional(),
}).passthrough();

export type MarketplaceOrderSummary = z.infer<typeof MarketplaceOrderSummarySchema>;

export const MarketplaceOrdersResponseSchema = z.object({
  items: z.array(MarketplaceOrderSummarySchema),
  total: z.number().int().nonnegative(),
  limit: z.number().int(),
  offset: z.number().int(),
  view: z.string(),
  view_counts: z.record(z.number().int()),
  generated_at: z.string().nullable().optional(),
}).passthrough();

const TimelineEventSchema = z.object({
  id: z.string(), kind: z.string(), label: z.string().optional(),
  actor_id: z.string().nullable().optional(), actor_role: z.string().nullable().optional(),
  from_status: z.string().nullable().optional(), to_status: z.string().nullable().optional(),
  revision: z.number().int().nullable().optional(),
  detail: z.unknown().nullable().optional(), created_at: z.string().nullable().optional(),
}).passthrough();

export const MarketplaceOrderDetailSchema = z.object({
  id: z.string(),
  reference: z.string(),
  status: z.string(),
  currency: z.string(),
  store: z.object({
    id: z.string(), name: z.string().nullable().optional(), slug: z.string().nullable().optional(),
    owner_id: z.string().nullable().optional(), admin_status: z.string().nullable().optional(),
  }).passthrough(),
  buyer: z.object({
    id: z.string(), name: z.string().nullable().optional(), email: z.string().nullable().optional(),
    phone: z.string().nullable().optional(), account_status: z.string().nullable().optional(),
  }).passthrough(),
  seller: z.object({
    id: z.string(), name: z.string().nullable().optional(), email: z.string().nullable().optional(),
    phone: z.string().nullable().optional(), account_status: z.string().nullable().optional(),
  }).passthrough(),
  items: z.array(z.object({
    id: z.string(), listing_id: z.string(), name: z.string(), price_unit: z.string().nullable().optional(),
    requested_quantity: z.number().int(), requested_unit_price_minor: z.number().int(),
    proposed_quantity: z.number().int().nullable().optional(), proposed_unit_price_minor: z.number().int().nullable().optional(),
    final_quantity: z.number().int().nullable().optional(), final_unit_price_minor: z.number().int().nullable().optional(),
    reserved_quantity: z.number().int(), deducted_quantity: z.number().int(), stock_state: z.string(),
  }).passthrough()),
  totals: z.object({
    requested_subtotal_minor: z.number().int().nullable().optional(),
    seller_subtotal_minor: z.number().int().nullable().optional(),
    delivery_fee_minor: z.number().int().nullable().optional(),
    total_minor: z.number().int().nullable().optional(),
    currency: z.string(), agreed: z.boolean(),
  }).passthrough(),
  fulfilment_detail: z.object({
    method: z.string(), requested_method: z.string(),
    address: z.string().nullable().optional(), contact_phone: z.string().nullable().optional(),
    note: z.string().nullable().optional(), dispatch_note: z.string().nullable().optional(),
  }).passthrough(),
  buyer_note: z.string().nullable().optional(),
  seller_note: z.string().nullable().optional(),
  decline_reason: z.string().nullable().optional(),
  cancel_reason: z.string().nullable().optional(),
  problem: z.object({ note: z.string().nullable().optional(), reported_at: z.string().nullable().optional() }).nullable().optional(),
  payment: z.object({
    arrangement: z.string().nullable().optional(),
    provider: z.object({
      id: z.string().nullable().optional(), name: z.string().nullable().optional(),
      url: z.string().nullable().optional(), domain: z.string().nullable().optional(),
    }).nullable().optional(),
    notice: z.string().optional(),
    reports: z.array(z.object({
      id: z.string(), kind: z.string(), actor_role: z.string(),
      reference: z.string().nullable().optional(), note: z.string().nullable().optional(),
      created_at: z.string().nullable().optional(),
    }).passthrough()),
  }).passthrough(),
  payment_deadline: z.object({
    deadline_at: z.string().nullable().optional(),
    passed_at: z.string().nullable().optional(),
    resolution_until: z.string().nullable().optional(),
    extension_count: z.number().int().nullable().optional(),
    extension_requested_at: z.string().nullable().optional(),
    escrow_initiated_reported_at: z.string().nullable().optional(),
    history: z.array(TimelineEventSchema).optional(),
  }).passthrough(),
  inventory_reservations: z.object({
    current: z.array(z.object({
      item_id: z.string(), stock_state: z.string(),
      reserved_quantity: z.number().int(), deducted_quantity: z.number().int(),
    })),
    derived_history: z.array(z.object({
      event_id: z.string(), kind: z.string(), effect: z.string(),
      created_at: z.string().nullable().optional(),
    }).passthrough()),
    note: z.string().optional(),
  }).passthrough(),
  seller_proposals: z.array(TimelineEventSchema),
  buyer_confirmations: z.array(TimelineEventSchema),
  timeline: z.array(TimelineEventSchema),
  conversation: z.object({
    available: z.boolean(),
    scope: z.string().optional(), reason: z.string().optional(),
    messages: z.array(z.object({
      id: z.string(), sender_id: z.string(), role: z.string(),
      content: z.string().nullable().optional(), msg_type: z.string().nullable().optional(),
      created_at: z.string().nullable().optional(),
    }).passthrough()),
  }).passthrough(),
  notifications: z.array(z.object({
    id: z.string(), kind: z.string(), recipient_role: z.string(),
    title: z.string(), body: z.string(), push_state: z.string(),
    pushed_at: z.string().nullable().optional(), read_at: z.string().nullable().optional(),
    created_at: z.string().nullable().optional(),
  }).passthrough()),
  investigation: OrderInvestigationSummarySchema.nullable().optional(),
  investigation_notes: z.array(z.object({
    id: z.string(), kind: z.string(), reason: z.string(),
    note: z.string().nullable().optional(), actor_id: z.string(), created_at: z.string().nullable().optional(),
  }).passthrough()),
  policy: z.string().optional(),
  created_at: z.string().nullable().optional(),
  updated_at: z.string().nullable().optional(),
}).passthrough();

export type MarketplaceOrderDetail = z.infer<typeof MarketplaceOrderDetailSchema>;

export const OrderActionInSchema = z.object({
  action: z.enum(["investigate", "note", "flag", "unflag", "escalate", "restrict", "restore", "resolve"]),
  reason: z.string().min(3).max(500),
  notes: z.string().max(2000).nullable().optional(),
  restriction_kind: z.enum(["payment_review", "delivery_review", "fraud_review", "other"]).nullable().optional(),
  expected_version: z.number().int().min(0).nullable().optional(),
}).strict().superRefine((value, ctx) => {
  if (value.action === "restrict" && !value.restriction_kind) {
    ctx.addIssue({ code: z.ZodIssueCode.custom, path: ["restriction_kind"], message: "Choose a restriction type." });
  }
  if (value.action !== "restrict" && value.restriction_kind != null) {
    ctx.addIssue({ code: z.ZodIssueCode.custom, path: ["restriction_kind"], message: "restriction_kind only applies to restrict." });
  }
});

export const OrderActionOutSchema = z.object({
  order: z.object({ id: z.string(), status: z.string(), investigation: OrderInvestigationSummarySchema.nullable().optional() }).passthrough(),
  version: z.number().int(),
  lifecycle_unchanged: z.boolean().optional(),
  approval_required: z.boolean().optional(),
}).passthrough();

// ── Unified investigation ───────────────────────────────────────────────────

export const InvestigateResultSchema = z.object({
  id: z.string(),
  label: z.string(),
  subtitle: z.string().nullable().optional(),
  href: z.string(),
  meta: z.string().nullable().optional(),
}).passthrough();

export const InvestigateSearchResponseSchema = z.object({
  query: z.string(),
  groups: z.object({
    buyers_sellers: z.array(InvestigateResultSchema),
    stores: z.array(InvestigateResultSchema),
    listings: z.array(InvestigateResultSchema),
    orders: z.array(InvestigateResultSchema),
    complaints: z.array(InvestigateResultSchema),
    disputes: z.array(InvestigateResultSchema),
    notifications: z.array(InvestigateResultSchema),
  }),
  counts: z.record(z.number().int()),
  total: z.number().int(),
  generated_at: z.string().nullable().optional(),
}).passthrough();

export type InvestigateSearchResponse = z.infer<typeof InvestigateSearchResponseSchema>;

// ── Escrow provider directory (existing backend, Phase 2 frontend) ──────────

const SectionSchema = z.record(z.unknown());
export const EscrowProviderRecordSchema = z.object({
  id: z.string(),
  display_name: z.string(),
  status: z.string(),
  tagline: z.string().nullable().optional(),
  public_notice: z.string().nullable().optional(),
  identity: z.object({
    canonical_domain: z.string(),
    website_url: z.string().nullable().optional(),
    legal_entity_name: z.string().nullable().optional(),
    legal_entity_confirmed: z.boolean().nullable().optional(),
    contact_email: z.string().nullable().optional(),
    contact_phone: z.string().nullable().optional(),
    terms_url: z.string().nullable().optional(),
    privacy_url: z.string().nullable().optional(),
    countries: z.array(z.string()).nullable().optional(),
  }).passthrough(),
  pricing: z.object({
    disclosure: z.string(),
    currency: z.string().optional(),
    basis: z.string().nullable().optional(),
    commission: z.unknown().nullable().optional(),
    processing_fees: z.array(z.unknown()).optional(),
    payout_fees: z.array(z.unknown()).optional(),
    source_url: z.string().nullable().optional(),
    last_verified: z.string().nullable().optional(),
    public_note: z.string().nullable().optional(),
  }).passthrough(),
  conditions: z.object({
    min_amount: z.number().nullable().optional(),
    max_amount: z.number().nullable().optional(),
    payment_methods: z.array(z.string()).nullable().optional(),
    payout_methods: z.array(z.string()).nullable().optional(),
    categories: z.array(z.string()).nullable().optional(),
    registration_required: z.boolean().nullable().optional(),
    kyc_required: z.boolean().nullable().optional(),
    regions: z.unknown().nullable().optional(),
  }).passthrough(),
  protection: z.object({
    release_conditions: z.string().nullable().optional(),
    refund_conditions: z.string().nullable().optional(),
    dispute_initiation: z.string().nullable().optional(),
    confirmation_window: z.string().nullable().optional(),
    how_funds_are_held: z.string().nullable().optional(),
    cancellation_policy: z.string().nullable().optional(),
  }).passthrough(),
  trust: z.object({
    identity_verification: z.string(),
    terms_review: z.string(),
    pricing_review: z.string(),
    operational_test: z.string(),
    last_verified: z.string().nullable().optional(),
    next_review: z.string().nullable().optional(),
    reviewed_by: z.string().nullable().optional(),
  }).passthrough(),
  transaction_setup: SectionSchema.optional(),
}).passthrough();

export const EscrowFreshnessSchema = z.object({
  state: z.string(),
  needs_review: z.boolean().optional(),
  warnings: z.array(z.string()).optional(),
  pricing: z.object({ state: z.string(), warning: z.string().nullable().optional() }).passthrough().optional(),
  record: z.object({ state: z.string(), warning: z.string().nullable().optional() }).passthrough().optional(),
}).passthrough();

export const EscrowProviderAdminSchema = z.object({
  record: EscrowProviderRecordSchema,
  freshness: EscrowFreshnessSchema,
  approval_blockers: z.array(z.string()),
  can_be_approved: z.boolean(),
  listed_publicly: z.boolean(),
  version: z.number().int(),
  revisions: z.array(z.object({
    id: z.string(), version: z.number().int(), kind: z.string(), actor_id: z.string().nullable().optional(),
    reason: z.string().nullable().optional(), source_url: z.string().nullable().optional(),
    source_note: z.string().nullable().optional(), created_at: z.string().nullable().optional(),
  }).passthrough()).optional(),
  cleared: z.array(z.string()).optional(),
  approval_status: z.string().optional(),
}).passthrough();

export type EscrowProviderAdmin = z.infer<typeof EscrowProviderAdminSchema>;

export const EscrowProvidersListResponseSchema = z.object({
  items: z.array(z.object({
    id: z.string(),
    name: z.string(),
    status: z.string(),
    freshness: z.string(),
    needs_review: z.boolean().optional(),
    can_be_approved: z.boolean(),
    version: z.number().int(),
    stored: z.boolean().optional(),
  }).passthrough()),
  allowed_domains: z.array(z.string()),
}).passthrough();

export type EscrowProvidersListResponse = z.infer<typeof EscrowProvidersListResponseSchema>;

// Mutation request contracts (escrow directory)
export const EscrowCreateInSchema = z.object({
  record: z.record(z.unknown()),
  reason: z.string().min(5).max(500),
}).strict();

export const EscrowEditInSchema = z.object({
  patch: z.record(z.unknown()),
  reason: z.string().min(5).max(500),
  expected_version: z.number().int().min(0).nullable().optional(),
  source_url: z.string().max(300).nullable().optional(),
  source_note: z.string().max(1000).nullable().optional(),
}).strict();

export const EscrowReviewInSchema = z.object({
  area: z.enum(["identity", "terms", "pricing", "operational"]),
  outcome: z.enum(["verified", "passed", "failed", "pending"]),
  reason: z.string().min(5).max(500),
  verified_on: z.string().max(10).nullable().optional(),
  next_review: z.string().max(10).nullable().optional(),
  source_url: z.string().max(300).nullable().optional(),
  source_note: z.string().max(1000).nullable().optional(),
  expected_version: z.number().int().min(0).nullable().optional(),
}).strict();

export const EscrowStatusInSchema = z.object({
  status: z.enum(["under_review", "approved", "suspended", "rejected"]),
  reason: z.string().min(5).max(500),
  public_notice: z.string().max(400).nullable().optional(),
  expected_version: z.number().int().min(0).nullable().optional(),
}).strict();

// Two-person approval union: 202 approval-pending envelope or immediate execution.
export const EscrowStatusOutSchema = z.union([
  z.object({ approval_required: z.literal(true), approval: z.object({ id: z.string() }).passthrough(), message: z.string().optional() }).passthrough(),
  EscrowProviderAdminSchema,
]);
