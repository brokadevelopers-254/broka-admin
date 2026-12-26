import { z } from "zod";

// ── Alert lifecycle (Phase 4, spec 4.6) ───────────────────────────────────────

export const AlertResolveInSchema = z
  .object({
    reason: z.string().max(500, "Reason must not exceed 500 characters").optional().nullable(),
    notes: z.string().max(2000, "Resolution notes must not exceed 2000 characters").optional().nullable(),
  })
  .strict();
export type AlertResolveIn = z.infer<typeof AlertResolveInSchema>;

export const AlertAssignInSchema = z
  .object({
    assignee_id: z.string().max(64, "Assignee id must not exceed 64 characters").nullable().optional(),
  })
  .strict();
export type AlertAssignIn = z.infer<typeof AlertAssignInSchema>;

export const AlertEvaluationResultSchema = z
  .object({
    trigger: z.string(),
    evaluated_at: z.string(),
    rules_checked: z.number().int().nonnegative(),
    raised_or_updated: z.array(z.number().int()),
    auto_resolved: z.number().int().nonnegative(),
    skipped_no_data: z.array(z.string()),
    hysteresis: z.array(z.string()),
    redis_reachable: z.boolean().nullable().optional(),
    rules: z
      .array(
        z
          .object({
            key: z.string(),
            dedup_key: z.string(),
            state: z.string(),
            value: z.record(z.string(), z.unknown()).optional(),
          })
          .passthrough(),
      )
      .optional()
      .default([]),
  })
  .passthrough();
export type AlertEvaluationResult = z.infer<typeof AlertEvaluationResultSchema>;

// ── Shared metric & probe shapes ──────────────────────────────────────────────

export const IntelligenceMetricSchema = z
  .object({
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
    caption: z.string().nullable().optional(),
    href: z.string().nullable().optional(),
    available: z.boolean(),
    unavailable_reason: z.string().nullable().optional(),
  })
  .passthrough();
export type IntelligenceMetric = z.infer<typeof IntelligenceMetricSchema>;

export const IntegrationProbeSchema = z
  .object({
    key: z.string(),
    name: z.string(),
    group: z.string(),
    status: z.string(),
    probe: z.string(),
    latency_ms: z.number().nullable(),
    detail: z.string(),
    metrics: z.record(z.string(), z.unknown()).optional().default({}),
  })
  .passthrough();
export type IntegrationProbe = z.infer<typeof IntegrationProbeSchema>;

export const IntegrationHealthSchema = z
  .object({
    generated_at: z.string(),
    cached: z.boolean(),
    cache_ttl_seconds: z.number().optional(),
    cache_age_seconds: z.number().optional(),
    probes: z.array(IntegrationProbeSchema),
    by_key: z.record(z.string(), IntegrationProbeSchema).optional().default({}),
    summary: z
      .object({
        ok: z.number().optional(),
        degraded: z.number().optional(),
        unavailable: z.number().optional(),
        unconfigured: z.number().optional(),
      })
      .passthrough(),
    notes: z.array(z.string()).optional().default([]),
  })
  .passthrough();
export type IntegrationHealth = z.infer<typeof IntegrationHealthSchema>;

// ── Background jobs & workers (spec 4.5) ──────────────────────────────────────

export const OpsLoopSchema = z
  .object({
    name: z.string(),
    label: z.string(),
    interval_seconds: z.number().nullable(),
    status: z.string(),
    alive_at: z.string().nullable().optional(),
    last_pass_finished_at: z.string().nullable(),
    last_pass_age_seconds: z.number().nullable(),
    last_pass_ms: z.number().nullable(),
    passes: z.number(),
    failures: z.number(),
    failing_tasks: z.array(z.object({ task: z.string(), count: z.number() }).passthrough()).optional().default([]),
  })
  .passthrough();
export type OpsLoop = z.infer<typeof OpsLoopSchema>;

export const OpsQueueSchema = z
  .object({
    name: z.string(),
    depth: z.number().nullable(),
    done: z.number(),
    failed: z.number(),
    dropped: z.number(),
  })
  .passthrough();
export type OpsQueue = z.infer<typeof OpsQueueSchema>;

export const OperationsJobsSchema = z
  .object({
    generated_at: z.string(),
    window_hours: z.number(),
    coverage: z
      .object({
        sampling_started_at: z.string().nullable(),
        samples: z.number(),
        instances_in_window: z.number().optional(),
        instances_reporting: z.number().optional(),
        sample_seconds: z.number().optional(),
        truncated: z.boolean().optional(),
      })
      .passthrough()
      .nullable()
      .optional(),
    loops: z.array(OpsLoopSchema).default([]),
    queues: z.array(OpsQueueSchema).default([]),
    queues_note: z.string(),
    arq: z
      .object({
        backend: z.string(),
        enabled: z.boolean(),
        reachable: z.boolean().nullable(),
        queue_key: z.string(),
        backlog: z.number().nullable(),
        latency_ms: z.number().nullable(),
        error_type: z.string().nullable().optional(),
        note: z.string(),
      })
      .passthrough(),
    tasks: z
      .array(
        z
          .object({
            loop: z.string(),
            task: z.string(),
            status: z.string(),
            window_failures: z.number(),
            last_ms: z.number().nullable(),
            avg_ms_process_cumulative: z.number().nullable(),
            last_failure_at: z.string().nullable(),
            last_failure_type: z.string().nullable(),
            process_cumulative: z
              .object({
                calls: z.number().nullable().optional(),
                successes: z.number().nullable().optional(),
                failures: z.number().nullable().optional(),
                timeouts: z.number().nullable().optional(),
              })
              .passthrough(),
            note: z.string(),
          })
          .passthrough(),
      )
      .default([]),
    background_metrics: z.array(IntelligenceMetricSchema).default([]),
    payment_processes: z
      .object({
        metrics: z.array(IntelligenceMetricSchema).default([]),
        reconciliation_loop: z.string().optional(),
      })
      .passthrough(),
    notification_metrics: z.array(IntelligenceMetricSchema).default([]),
    database_metrics: z.array(IntelligenceMetricSchema).default([]),
    truncated: z.boolean(),
  })
  .passthrough();
export type OperationsJobs = z.infer<typeof OperationsJobsSchema>;

// ── Notification delivery summary (spec 4.4) ──────────────────────────────────

const StageBucketSchema = z.object({
  created: z.number().default(0),
  pending: z.number().default(0),
  sending: z.number().default(0),
  accepted: z.number().default(0),
  delivered: z.number().default(0),
  opened: z.number().default(0),
  failed: z.number().default(0),
  expired: z.number().default(0),
  cancelled: z.number().default(0),
  skipped: z.number().default(0),
  simulated: z.number().default(0),
});

const LedgerChannelSchema = z
  .object({
    created: z.number().default(0),
    status_counts: z.record(z.string(), z.number()).default({}),
    queued_pending: z.number().default(0),
    sending_in_flight: z.number().default(0),
    provider_accepted_rows: z.number().default(0),
    provider_accepted_not_yet_delivered: z.number().default(0),
    delivered_timestamp_rows: z.number().default(0),
    delivered_status_without_timestamp: z.number().default(0),
    read_opened_timestamp_rows: z.number().default(0),
    failed: z.number().default(0),
    expired: z.number().default(0),
    cancelled: z.number().default(0),
    superseded_collapsed: z.number().default(0),
    skipped: z.number().default(0),
    skipped_opted_out: z.number().default(0),
    simulated: z.number().default(0),
    scheduled_retries_due_later: z.number().default(0),
    retried_rows: z.number().default(0),
    max_attempts: z.number().default(0),
    avg_attempts: z.number().nullable().optional(),
    providers: z.record(z.string(), z.number()).default({}),
    broadcast: StageBucketSchema,
    transactional: StageBucketSchema,
    duplicate_idempotency_rows: z.number().default(0),
    idempotency_distinct_keys: z.number().optional(),
  })
  .passthrough();

const MobilePushChannelSchema = z
  .object({
    created: z.number().default(0),
    status_counts: z.record(z.string(), z.number()).default({}),
    queued: z.number().default(0),
    sending: z.number().default(0),
    retry_scheduled: z.number().default(0),
    provider_accepted_status: z.number().default(0),
    provider_message_id_rows: z.number().default(0),
    delivered_timestamp_rows: z.number().default(0),
    read_at_rows: z.number().default(0),
    failed: z.number().default(0),
    providers: z.record(z.string(), z.number()).default({}),
    suppressed_for_duplicate: z.string().nullable().optional(),
    device_attempts: z
      .object({
        total: z.number().default(0),
        provider_accepted: z.number().default(0),
        delivered: z.number().default(0),
        failed: z.number().default(0),
        queued: z.number().default(0),
        retry_scheduled: z.number().default(0),
      })
      .passthrough(),
    retried_rows: z.number().default(0),
    max_attempts: z.number().default(0),
  })
  .passthrough();

const InAppChannelSchema = z
  .object({
    created: z.number().default(0),
    status_counts: z.record(z.string(), z.number()).default({}),
    queued: z.number().default(0),
    sending: z.number().default(0),
    delivered_in_feed: z.number().default(0),
    read_at_rows: z.number().default(0),
    failed: z.number().default(0),
    read_at_rows_all_channels: z.number().optional(),
  })
  .passthrough();

export const DeliverySummarySchema = z
  .object({
    generated_at: z.string(),
    window_days: z.number(),
    since: z.string(),
    to: z.string(),
    channels: z.object({
      sms: LedgerChannelSchema,
      email: LedgerChannelSchema,
      web_push: LedgerChannelSchema,
      mobile_push: MobilePushChannelSchema,
      in_app: InAppChannelSchema,
      announcements: z.object({
        campaigns: z.array(z.object({ status: z.string(), type: z.string(), count: z.number() })).default([]),
        total_created: z.number().default(0),
      }),
    }),
    failure_reasons: z
      .array(
        z.object({
          channel: z.string(),
          category: z.string(),
          code: z.string().nullable(),
          provider: z.string().nullable(),
          count: z.number(),
        }),
      )
      .default([]),
    consent_events: z
      .array(z.object({ preference: z.string(), enabled: z.boolean(), count: z.number() }))
      .default([]),
    definitions: z.record(z.string(), z.string()).default({}),
  })
  .passthrough();
export type DeliverySummary = z.infer<typeof DeliverySummarySchema>;

// ── Unified Intelligence workspace (spec 4.1 A–F) ─────────────────────────────

const TimePointSchema = z.object({ date: z.string(), value: z.number().nullable() });

const RetentionCohortSchema = z
  .object({
    cohort_date: z.string(),
    registered: z.number(),
    d1_retained: z.number().nullable().optional(),
    d1_pct: z.number().nullable().optional(),
    d7_pct: z.number().nullable().optional(),
    d30_pct: z.number().nullable().optional(),
  })
  .passthrough();

const UsersSectionSchema = z
  .object({
    key: z.string(),
    title: z.string(),
    letter: z.string(),
    metrics: z.array(IntelligenceMetricSchema).default([]),
    activity_trend: z.array(TimePointSchema).default([]),
    activity_coverage_started_on: z.string().nullable(),
    retention: z
      .object({
        coverage_started_on: z.string().nullable(),
        cohorts: z.array(RetentionCohortSchema).default([]),
        scored_window_note: z.string().optional(),
      })
      .passthrough(),
    definitions: z.record(z.string(), z.string()).optional().default({}),
  })
  .passthrough();

const CommerceSectionSchema = z
  .object({
    key: z.string(),
    title: z.string(),
    letter: z.string(),
    metrics: z.array(IntelligenceMetricSchema).default([]),
    store_rankings: z
      .array(
        z
          .object({
            store_id: z.string(),
            store_name: z.string(),
            is_open: z.boolean().nullable(),
            admin_status: z.string().nullable(),
            orders_created_in_window: z.number(),
            completed_from_cohort: z.number(),
            completed_value_minor: z.number(),
          })
          .passthrough(),
      )
      .default([]),
    store_rankings_currency_note: z.string().optional(),
    category_supply_snapshot: z.record(z.string(), z.number()).optional().default({}),
    definitions: z.record(z.string(), z.string()).optional().default({}),
  })
  .passthrough();

const RankingListingSchema = z
  .object({
    listing_id: z.string().optional(),
    name: z.string().nullable().optional(),
    category: z.string().nullable().optional(),
    county: z.string().nullable().optional(),
    viewers: z.number().optional(),
    savers: z.number().optional(),
    contacters: z.number().optional(),
    score: z.number().optional(),
    previous_score: z.number().optional(),
    delta: z.number().optional(),
    growth_pct: z.number().nullable().optional(),
    view_to_contact_pct: z.number().nullable().optional(),
  })
  .passthrough();

const SearchTermRowSchema = z.object({
  term: z.string(),
  searches: z.number(),
  zero_result_searches: z.number(),
  zero_result_rate: z.number().nullable(),
  avg_results: z.number().nullable(),
});

const MarketplaceSectionSchema = z
  .object({
    key: z.string(),
    title: z.string(),
    letter: z.string(),
    popular_listings: z.array(RankingListingSchema).default([]),
    fast_growing_listings: z.array(RankingListingSchema).default([]),
    trending_listings: z.array(RankingListingSchema).default([]),
    most_contacted_listings: z.array(RankingListingSchema).default([]),
    most_saved_listings: z.array(RankingListingSchema).default([]),
    ranking_formula: z.string().nullable().optional(),
    category_demand: z
      .array(
        z
          .object({
            key: z.string().optional(),
            label: z.string().optional(),
            signal: z.string().optional(),
            supply_live: z.number().optional(),
            demand: z.number().optional(),
            demand_previous: z.number().optional(),
            demand_change_pct: z.number().nullable().optional(),
            demand_per_listing: z.number().nullable().optional(),
            new_listings: z.number().optional(),
            recommendation: z.string().optional(),
          })
          .passthrough(),
      )
      .default([]),
    county_demand: z
      .array(
        z
          .object({
            key: z.string().optional(),
            label: z.string().optional(),
            supply_live: z.number().optional(),
            stores: z.number().optional(),
            buyer_threads: z.number().optional(),
            buyer_threads_previous: z.number().optional(),
            buyer_threads_change_pct: z.number().nullable().optional(),
          })
          .passthrough(),
      )
      .default([]),
    category_growth: z.record(z.string(), z.unknown()).optional().default({}),
    organic_vs_featured: z
      .array(
        z.object({
          group: z.string(),
          featured_flag: z.boolean(),
          active_listings_now: z.number(),
          listing_views_in_window: z.number(),
          avg_views_per_active_listing: z.number().nullable(),
        }),
      )
      .default([]),
    search_trends: z
      .object({
        coverage_started_on: z.string().nullable(),
        available: z.boolean(),
        total_searches: z.number().nullable(),
        previous_searches: z.number().nullable().optional(),
        zero_result_searches: z.number().nullable(),
        zero_result_rate_pct: z.number().nullable(),
        top_queries: z.array(SearchTermRowSchema).default([]),
        zero_result_queries: z.array(SearchTermRowSchema).default([]),
        categories: z.array(SearchTermRowSchema.extend({ previous_searches: z.number().nullable().optional() })).default([]),
        definitions: z.record(z.string(), z.string()).optional(),
      })
      .passthrough(),
    search_failures: z
      .object({
        coverage_started_on: z.string().nullable(),
        zero_result_rate_pct: z.number().nullable(),
        zero_result_searches: z.number().nullable(),
        total_searches: z.number().nullable(),
        top_zero_result_queries: z.array(SearchTermRowSchema).default([]),
      })
      .passthrough(),
    definitions: z.record(z.string(), z.unknown()).optional().default({}),
  })
  .passthrough();

const FinancialSectionSchema = z
  .object({
    key: z.string(),
    title: z.string(),
    letter: z.string(),
    metrics: z.array(IntelligenceMetricSchema).default([]),
    revenue: z
      .object({
        income_streams: z.array(z.unknown()).default([]),
        currency: z.string().nullable(),
        revenue_report_costs: z.unknown().optional(),
      })
      .passthrough(),
    cost_breakdown_by_currency: z
      .array(
        z.object({
          currency: z.string(),
          estimated_cost_minor: z.number().nullable(),
          estimated_services_priced: z.number(),
          actual_cost_minor: z.number().nullable(),
          actual_services_with_records: z.number(),
          services_total: z.number(),
          services_with_usage: z.number(),
          input_tokens: z.number(),
          output_tokens: z.number(),
        }),
      )
      .default([]),
    ai_service_keys: z
      .array(
        z
          .object({
            service_key: z.string(),
            estimated_cost_minor: z.number().nullable(),
            actual_cost_minor: z.number().nullable(),
            currency: z.string().nullable(),
            requests_total: z.number().nullable().optional(),
            input_tokens: z.number().nullable().optional(),
            output_tokens: z.number().nullable().optional(),
          })
          .passthrough(),
      )
      .default([]),
    legacy_platform_cost_ledger: z
      .object({
        rows: z
          .array(z.object({ currency: z.string(), estimated_flag: z.boolean(), amount_minor: z.number() }))
          .default([]),
        note: z.string().optional(),
      })
      .passthrough(),
    external_escrow: z
      .object({
        currency: z.string(),
        unit: z.string(),
        created_in_window_count: z.number(),
        created_in_window_amount_kes: z.number(),
        funded_in_window_count: z.number(),
        funded_in_window_amount_kes: z.number(),
        currently_open_or_unsettled_count: z.number(),
        currently_open_or_unsettled_amount_kes: z.number(),
        by_current_status: z.array(z.object({ status: z.string(), count: z.number(), amount_kes: z.number() })).default([]),
        warning: z.string(),
      })
      .passthrough(),
    reconciliation_discrepancies: z
      .object({
        available: z.boolean(),
        trial_balance: z.record(z.string(), z.unknown()).optional(),
        unavailable_reason: z.string().optional(),
        note: z.string().optional(),
      })
      .passthrough(),
    can_view_financial_records: z.boolean(),
    definitions: z.record(z.string(), z.string()).optional().default({}),
  })
  .passthrough();

const ZenoSectionSchema = z
  .object({
    key: z.string(),
    title: z.string(),
    letter: z.string(),
    metrics: z.array(IntelligenceMetricSchema).default([]),
    requests_by_mode: z.record(z.string(), z.number()).default({}),
    requests_by_feature: z.array(z.object({ feature: z.string(), calls: z.number(), succeeded: z.number(), failed: z.number() })).default([]),
    model_provider_usage: z
      .array(
        z.object({
          provider: z.string(),
          service_key: z.string(),
          model: z.string().nullable(),
          calls: z.number(),
          input_tokens: z.number(),
          output_tokens: z.number(),
          estimated_cost_minor: z.number(),
          unpriced_calls: z.number(),
          currency: z.string(),
        }),
      )
      .default([]),
    provider_errors: z
      .array(
        z.object({
          provider: z.string(),
          service_key: z.string(),
          failed_or_rejected: z.number(),
          total_events: z.number(),
          failure_rate_pct: z.number().nullable(),
        }),
      )
      .default([]),
    latency: z
      .object({
        admin_jarvis_sampled_turns: z.number(),
        admin_jarvis_total_assistant_turns_in_window: z.number(),
        admin_jarvis_latency_capped_at: z.number().optional(),
        p50_ms: z.number().nullable(),
        p95_ms: z.number().nullable(),
        avg_ms: z.number().nullable(),
        tools_invoked_total: z.number(),
        tool_errors_total: z.number(),
        synthesis_modes: z.record(z.string(), z.number()).default({}),
        turns_by_provider: z.record(z.string(), z.number()).default({}),
        customer_zeno_latency_available: z.boolean(),
        customer_zeno_latency_reason: z.string(),
      })
      .passthrough(),
    costs: z
      .object({
        ai_estimated_cost_minor: z.number().nullable(),
        ai_actual_cost_minor: z.number().nullable(),
        currency: z.string().nullable(),
        unpriced_ai_events: z.number(),
        input_tokens: z.number(),
        output_tokens: z.number(),
        note: z.string(),
      })
      .passthrough(),
    engagement: z
      .object({
        unique_customer_users: z.number(),
        previous_unique_customer_users: z.number(),
        active_conversations: z.number(),
        new_conversations: z.number(),
        customer_assistant_mode_turns: z.number(),
        customer_buying_mode_turns: z.number(),
        negotiation_ai_via_ai_messages_note: z.string().optional(),
      })
      .passthrough(),
    coverage_notes: z.array(z.string()).default([]),
  })
  .passthrough();

const OperationalSectionSchema = z
  .object({
    key: z.string(),
    title: z.string(),
    letter: z.string(),
    metrics: z.array(IntelligenceMetricSchema).default([]),
    coverage: z
      .object({
        sampling_started_at: z.string().nullable(),
        samples: z.number(),
        instances_reporting: z.number().optional(),
        reporting_now_instances: z.number().optional(),
        unavailable_reason: z.string().nullable().optional(),
        truncated: z.boolean().optional(),
        pool_live_this_process: z.record(z.string(), z.unknown()).optional(),
        database_probe: IntegrationProbeSchema.nullable().optional(),
        redis_probe: IntegrationProbeSchema.nullable().optional(),
      })
      .passthrough(),
    loops: z.array(OpsLoopSchema).default([]),
    queues: z.array(OpsQueueSchema).default([]),
    background_metrics: z.array(IntelligenceMetricSchema).default([]),
    integrations: z
      .object({
        summary: z.record(z.string(), z.number()).default({}),
        probes: z.array(IntegrationProbeSchema).default([]),
        generated_at: z.string().nullable().optional(),
        cached: z.boolean().optional(),
      })
      .passthrough(),
    definitions: z.record(z.string(), z.string()).optional().default({}),
  })
  .passthrough();

export const IntelligenceWorkspaceSchema = z
  .object({
    generated_at: z.string(),
    window_days: z.number(),
    from: z.string(),
    to: z.string(),
    previous_from: z.string(),
    previous_to: z.string(),
    can_view_financial_records: z.boolean(),
    sections: z.array(
      z.object({ key: z.string(), title: z.string(), letter: z.string(), metrics: z.array(IntelligenceMetricSchema).optional() }).passthrough(),
    ),
    by_key: z.object({
      users: UsersSectionSchema,
      commerce: CommerceSectionSchema,
      marketplace: MarketplaceSectionSchema,
      financial: FinancialSectionSchema,
      zeno: ZenoSectionSchema,
      operational: OperationalSectionSchema,
    }),
    not_instrumented: z.array(z.object({ metric: z.string(), reason: z.string() })).default([]),
  })
  .passthrough();
export type IntelligenceWorkspace = z.infer<typeof IntelligenceWorkspaceSchema>;

// ── Historical analytics (spec 4.2) ───────────────────────────────────────────

export const HistoricalSeriesSchema = z
  .object({
    key: z.string(),
    title: z.string(),
    unit: z.string(),
    coverage_started_on: z.string().nullable(),
    demand_coverage_started_on: z.string().nullable().optional(),
    supply_coverage_started_on: z.string().nullable().optional(),
    source: z.string(),
    currency: z.string().nullable().optional(),
    currencies_present: z.array(z.string()).optional(),
    truncated: z.boolean().optional(),
    points: z.array(TimePointSchema).default([]),
    extra_series: z
      .array(
        z.object({
          key: z.string(),
          title: z.string(),
          unit: z.string(),
          coverage_started_on: z.string().nullable(),
          points: z.array(TimePointSchema).default([]),
        }),
      )
      .default([]),
    comparison: z
      .object({
        current_avg: z.number().nullable().optional(),
        previous_avg: z.number().nullable().optional(),
        current_sum: z.number().nullable().optional(),
        previous_sum: z.number().nullable().optional(),
        change_pct: z.number().nullable().optional(),
      })
      .passthrough(),
    note: z.string(),
  })
  .passthrough();
export type HistoricalSeries = z.infer<typeof HistoricalSeriesSchema>;

export const IntelligenceHistoricalSchema = z
  .object({
    generated_at: z.string(),
    days: z.number(),
    from: z.string(),
    to: z.string(),
    previous_from: z.string(),
    previous_to: z.string(),
    series: z.array(HistoricalSeriesSchema),
  })
  .passthrough();
export type IntelligenceHistorical = z.infer<typeof IntelligenceHistoricalSchema>;

export const SnapshotCaptureOutSchema = z
  .object({
    snapshot_date: z.string(),
    total_users: z.number().int(),
    active_stores: z.number().int(),
    active_listings: z.number().int(),
    available_listings: z.number().int(),
    listings_by_category: z.record(z.string(), z.number()).default({}),
    stores_by_category: z.record(z.string(), z.number()).default({}),
    source: z.string(),
  })
  .passthrough();
export type SnapshotCaptureOut = z.infer<typeof SnapshotCaptureOutSchema>;

// ── Marketplace conversation oversight (spec 4.3 item 2) ─────────────────────

export const MarketplaceConversationsSchema = z
  .object({
    items: z.array(
      z.object({
        store_id: z.string(),
        store_name: z.string(),
        buyer_id: z.string(),
        message_count: z.number().int(),
        ai_message_count: z.number().int(),
        last_message_at: z.string().nullable(),
      }),
    ),
    total: z.number().int(),
    limit: z.number().int(),
    offset: z.number().int(),
    days: z.number().int(),
    can_view_messages: z.boolean(),
    note: z.string(),
  })
  .passthrough();
export type MarketplaceConversations = z.infer<typeof MarketplaceConversationsSchema>;

export const MarketplaceConversationThreadSchema = z
  .object({
    store_id: z.string(),
    buyer_id: z.string(),
    scope: z.string(),
    messages: z.array(
      z
        .object({
          id: z.string(),
          sender_id: z.string().nullable().optional(),
          role: z.string(),
          content: z.string().nullable(),
          msg_type: z.string().nullable().optional(),
          via_ai: z.boolean(),
          created_at: z.string().nullable(),
        })
        .passthrough(),
    ),
  })
  .passthrough();
export type MarketplaceConversationThread = z.infer<typeof MarketplaceConversationThreadSchema>;
