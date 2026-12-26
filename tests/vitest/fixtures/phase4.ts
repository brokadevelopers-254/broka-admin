export const phase4AlertFixture = {
  id: 7,
  kind: "ops_api_failures",
  severity: "high",
  source: "alert_evaluator",
  title: "Repeated API 5xx failures",
  body: "5xx error rate exceeded 10% over the last 10 minutes (deduplicated).",
  href: "/operations",
  status: "open",
  first_detected_at: "2026-12-25T08:00:00Z",
  last_detected_at: "2026-12-25T11:30:00Z",
  occurrence_count: 6,
  assigned_to: null,
  assigned_to_name: null,
  resolution_notes: null,
  escalated_at: "2026-12-25T10:00:00Z",
  created_at: "2026-12-25T08:00:00Z",
  acknowledged_at: null,
  acknowledged_by: null,
  resolved_at: null,
  meta: { dedup_key: "ops_api_failures" },
};

export function makeMetric(overrides: Record<string, unknown> = {}) {
  return {
    key: "m_key",
    label: "Metric label",
    kind: "period",
    unit: "count",
    good: "up",
    value: 10,
    previous: 8,
    delta: 2,
    change_pct: 25,
    definition: "Definition of the metric.",
    caption: null,
    href: null,
    available: true,
    unavailable_reason: null,
    ...overrides,
  };
}

export const integrationHealthFixture = {
  generated_at: "2026-12-25T11:00:00Z",
  cached: true,
  cache_ttl_seconds: 20,
  cache_age_seconds: 4.2,
  probes: [
    {
      key: "database", name: "PostgreSQL / Database", group: "database", status: "ok",
      probe: "select_1", latency_ms: 1.4, detail: "SELECT 1 succeeded.",
      metrics: { pool_size: 5, checked_out: 1, max_connections: 20, pool_scope: "this_process_only" },
    },
    {
      key: "redis", name: "Redis / ARQ broker", group: "queue", status: "ok",
      probe: "redis_ping_and_arq_zcard", latency_ms: 0.8, detail: "Redis PING succeeded.",
      metrics: { arq_backlog: 3 },
    },
    {
      key: "sms", name: "SMS provider", group: "sms", status: "unconfigured",
      probe: "provider_balance_and_ping", latency_ms: null, detail: "ConsoleSMS fallback active — no external texts are delivered.",
      metrics: { provider: "console" },
    },
    {
      key: "email", name: "Email provider (Resend)", group: "email", status: "degraded",
      probe: "resend_domains_list", latency_ms: 210.5, detail: "Reachable, sender domain not verified.",
      metrics: { provider: "resend" },
    },
    {
      key: "push_mobile", name: "Mobile push (Firebase FCM)", group: "push", status: "ok",
      probe: "fcm_oauth_token_mint", latency_ms: 180.0, detail: "Service-account token minted. No message sent.",
      metrics: { provider: "fcm" },
    },
    {
      key: "push_browser", name: "Browser Web Push (VAPID)", group: "push", status: "ok",
      probe: "local_capability_and_delivery_ledger", latency_ms: 0.2, detail: "VAPID keys present for local web-push signing.",
      metrics: { vapid_configured: true },
    },
    {
      key: "ai_openrouter", name: "AI provider: OpenRouter", group: "ai", status: "ok",
      probe: "openrouter_auth_key", latency_ms: 95.0, detail: "API key valid.",
      metrics: { provider: "openrouter" },
    },
    {
      key: "ai_gemini", name: "AI provider: Google Gemini", group: "ai", status: "unavailable",
      probe: "gemini_models_list", latency_ms: 1200.0, detail: "Gemini probe failed (TimeoutError).",
      metrics: { error_type: "TimeoutError" },
    },
    {
      key: "ai_deepseek", name: "AI provider: DeepSeek", group: "ai", status: "unconfigured",
      probe: "deepseek_balance", latency_ms: null, detail: "API key not configured.",
      metrics: {},
    },
    {
      key: "ai_groq", name: "AI provider: Groq", group: "ai", status: "ok",
      probe: "groq_models_list", latency_ms: 88.0, detail: "Models endpoint returned 200.",
      metrics: {},
    },
  ],
  by_key: {},
  summary: { ok: 6, degraded: 1, unavailable: 1, unconfigured: 2 },
  notes: [
    "No SMS, email, push or AI inference request is sent by these checks.",
    "External provider acceptance never proves message delivery to a device.",
  ],
};

export const operationsJobsFixture = {
  generated_at: "2026-12-25T11:00:00Z",
  window_hours: 24,
  coverage: { sampling_started_at: "2026-12-24T11:00:00Z", samples: 1440, instances_in_window: 2, instances_reporting: 2, sample_seconds: 60, truncated: false },
  loops: [
    {
      name: "notification_sweeper", label: "Notification delivery sweeper", interval_seconds: 60, status: "ok",
      alive_at: "2026-12-25T10:59:30Z", last_pass_finished_at: "2026-12-25T10:59:55Z", last_pass_age_seconds: 5,
      last_pass_ms: 42.5, passes: 1400, failures: 0, failing_tasks: [],
    },
    {
      name: "periodic_maintenance", label: "Periodic maintenance", interval_seconds: 300, status: "stale",
      alive_at: "2026-12-25T09:00:00Z", last_pass_finished_at: "2026-12-25T09:00:10Z", last_pass_age_seconds: 7200,
      last_pass_ms: 910.0, passes: 22, failures: 2, failing_tasks: [{ task: "session_cleanup", count: 3 }],
    },
  ],
  queues: [
    { name: "push", depth: 12, done: 900, failed: 4, dropped: 0 },
  ],
  queues_note: "In-process logical queue depths sum the newest sample of each reporting process; they are process memory queues, not Redis ARQ.",
  arq: {
    backend: "redis", enabled: true, reachable: true, queue_key: "arq:queue", backlog: 7, latency_ms: 0.9, error_type: null,
    note: "ARQ uses Redis ZSET 'arq:queue' (ZCARD = queued jobs not yet dequeued).",
  },
  tasks: [
    {
      loop: "periodic_maintenance", task: "session_cleanup", status: "failing_recently", window_failures: 3,
      last_ms: 250.0, avg_ms_process_cumulative: 180.5, last_failure_at: "2026-12-25T09:00:10Z", last_failure_type: "TimeoutError",
      process_cumulative: { calls: 120, successes: 117, failures: 3, timeouts: 1 },
      note: "process_cumulative covers latest reporting instance since start; window_failures sums durable ops_samples counters over the selected window.",
    },
    {
      loop: "notification_sweeper", task: "dispatch_notifications", status: "ok", window_failures: 0,
      last_ms: 31.2, avg_ms_process_cumulative: 28.4, last_failure_at: null, last_failure_type: null,
      process_cumulative: { calls: 500, successes: 500, failures: 0, timeouts: 0 },
      note: "process_cumulative covers latest reporting instance since start; window_failures sums durable ops_samples counters over the selected window.",
    },
  ],
  background_metrics: [
    makeMetric({ key: "task_failures", label: "Failed background tasks", value: 3, previous: 1, good: "down" }),
  ],
  payment_processes: {
    metrics: [
      makeMetric({ key: "payments_pending", label: "Pending payment attempts", value: 14, previous: 12, good: "down" }),
      makeMetric({ key: "unmeasured_pay", label: "Settlement lag", value: null, previous: null, available: false, unavailable_reason: "No settlement webhook timestamps recorded." }),
    ],
    reconciliation_loop: "periodic (tasks: e_confirm_reconciliation, zetupay_reconciliation, m_pesa_reconciliation)",
  },
  notification_metrics: [
    makeMetric({ key: "push_failed", label: "Push send failures", value: 2, previous: 0, good: "down" }),
  ],
  database_metrics: [
    makeMetric({ key: "db_timeouts", label: "Database connection timeouts", value: 0, previous: 1, good: "down" }),
  ],
  truncated: false,
};

function stageBucket(overrides: Record<string, number> = {}) {
  return {
    created: 0, pending: 0, sending: 0, accepted: 0, delivered: 0, opened: 0,
    failed: 0, expired: 0, cancelled: 0, skipped: 0, simulated: 0, ...overrides,
  };
}

function ledgerChannel(overrides: Record<string, unknown> = {}) {
  return {
    created: 0, status_counts: {}, queued_pending: 0, sending_in_flight: 0,
    provider_accepted_rows: 0, provider_accepted_not_yet_delivered: 0,
    delivered_timestamp_rows: 0, delivered_status_without_timestamp: 0, read_opened_timestamp_rows: 0,
    failed: 0, expired: 0, cancelled: 0, superseded_collapsed: 0, skipped: 0, skipped_opted_out: 0,
    simulated: 0, scheduled_retries_due_later: 0, retried_rows: 0, max_attempts: 0, avg_attempts: null,
    providers: {}, broadcast: stageBucket(), transactional: stageBucket(),
    duplicate_idempotency_rows: 0, idempotency_distinct_keys: 0,
    ...overrides,
  };
}

export const deliverySummaryFixture = {
  generated_at: "2026-12-25T11:00:00Z",
  window_days: 7,
  since: "2026-12-18T11:00:00Z",
  to: "2026-12-25T11:00:00Z",
  channels: {
    sms: ledgerChannel({
      created: 200, status_counts: { delivered: 80, accepted: 20, failed: 10 },
      queued_pending: 40, sending_in_flight: 5, provider_accepted_rows: 120, provider_accepted_not_yet_delivered: 30,
      delivered_timestamp_rows: 85, read_opened_timestamp_rows: 0, failed: 10, expired: 4,
      skipped: 6, skipped_opted_out: 6, superseded_collapsed: 5, simulated: 0,
      scheduled_retries_due_later: 7, retried_rows: 14, max_attempts: 4, avg_attempts: 1.2,
      providers: { texin: 200 }, duplicate_idempotency_rows: 0, idempotency_distinct_keys: 200,
      broadcast: stageBucket({ created: 150, accepted: 90, delivered: 60 }), transactional: stageBucket({ created: 50, accepted: 30, delivered: 20 }),
    }),
    email: ledgerChannel({ created: 50, provider_accepted_rows: 48, delivered_timestamp_rows: 12, read_opened_timestamp_rows: 3, providers: { resend: 50 } }),
    web_push: ledgerChannel({
      created: 60, provider_accepted_rows: 55, delivered_timestamp_rows: 0, read_opened_timestamp_rows: 9,
      expired: 2, skipped_opted_out: 1, superseded_collapsed: 2, providers: { fcm_webpush: 55 },
    }),
    mobile_push: {
      created: 500, status_counts: { provider_accepted: 480, failed: 20 }, queued: 0, sending: 0, retry_scheduled: 0,
      provider_accepted_status: 480, provider_message_id_rows: 480, delivered_timestamp_rows: 0, read_at_rows: 120,
      failed: 20, providers: { fcm: 500 }, suppressed_for_duplicate: "Devices already accepted are skipped on later sweeps.",
      device_attempts: { total: 620, provider_accepted: 600, delivered: 0, failed: 20, queued: 0, retry_scheduled: 0 },
      retried_rows: 25, max_attempts: 5,
    },
    in_app: {
      created: 300, status_counts: {}, queued: 5, sending: 0, delivered_in_feed: 295, read_at_rows: 140, failed: 0, read_at_rows_all_channels: 260,
    },
    announcements: {
      campaigns: [{ status: "published", type: "announcement", count: 3 }, { status: "draft", type: "maintenance", count: 1 }],
      total_created: 4,
    },
  },
  failure_reasons: [
    { channel: "sms", category: "provider_rejected", code: "INVALID_NUMBER", provider: "texin", count: 6 },
    { channel: "mobile_push", category: "unregistered", code: null, provider: "fcm", count: 10 },
  ],
  consent_events: [{ preference: "sms_marketing", enabled: false, count: 12 }],
  definitions: {
    provider_accepted: "The provider accepted the message. NOT proof of delivery.",
  },
};

const escWarning = "External escrow amounts are buyer goods money held by external provider E-Confirm. They are NEVER BROKA-held funds, NEVER BROKA balance and NEVER BROKA revenue. Commission fields on these rows are snapshots, not recognised revenue.";

export function buildIntelligenceWorkspaceFixture(canViewFinancial = false) {
  return {
    generated_at: "2026-12-25T11:00:00Z",
    window_days: 30,
    from: "2026-11-25T11:00:00Z",
    to: "2026-12-25T11:00:00Z",
    previous_from: "2026-10-26T11:00:00Z",
    previous_to: "2026-11-25T11:00:00Z",
    can_view_financial_records: canViewFinancial,
    sections: [
      { key: "users", title: "A. User intelligence", letter: "A" },
      { key: "commerce", title: "B. Commerce intelligence", letter: "B" },
      { key: "marketplace", title: "C. Marketplace intelligence", letter: "C" },
      { key: "financial", title: "D. Financial intelligence", letter: "D" },
      { key: "zeno", title: "E. Zeno intelligence", letter: "E" },
      { key: "operational", title: "F. Operational intelligence", letter: "F" },
    ],
    by_key: {
      users: {
        key: "users", title: "A. User intelligence", letter: "A",
        metrics: [
          makeMetric({ key: "total_registered_users", label: "Total registered users", value: 1250, previous: 1200 }),
          makeMetric({ key: "dau", label: "Daily active users", value: 84, previous: 79, available: true }),
          makeMetric({ key: "retention_d1_pct", label: "Day-1 retention (mature cohorts)", value: null, previous: null, unit: "percent", caption: "No mature Day-1 cohorts after coverage began." }),
          makeMetric({ key: "mau", label: "Monthly active users (30d)", value: null, previous: null, available: false, unavailable_reason: "No user activity days have been recorded yet." }),
        ],
        activity_trend: [
          { date: "2026-12-22", value: null },
          { date: "2026-12-23", value: null },
          { date: "2026-12-24", value: 79 },
          { date: "2026-12-25", value: 84 },
        ],
        activity_coverage_started_on: "2026-12-24",
        retention: {
          coverage_started_on: "2026-12-20",
          cohorts: [{ cohort_date: "2026-12-20", registered: 40, d1_retained: 12, d1_pct: 30.0, d7_pct: null, d30_pct: null }],
          scored_window_note: "Only mature post-coverage cohorts scored.",
        },
        definitions: { dau_wau_mau: "From user_activity_days." },
      },
      commerce: {
        key: "commerce", title: "B. Commerce intelligence", letter: "B",
        metrics: [
          makeMetric({ key: "active_stores", label: "Active stores", value: 42, kind: "point", previous: null }),
          makeMetric({ key: "order_requests", label: "Order requests", value: 130, previous: 110 }),
          makeMetric({ key: "seller_response_rate_pct", label: "Seller response rate (24h matured)", value: 76.5, previous: 70.1, unit: "percent" }),
        ],
        store_rankings: [
          { store_id: "st-1", store_name: "Nairobi Electronics Hub", is_open: true, admin_status: "active", orders_created_in_window: 40, completed_from_cohort: 31, completed_value_minor: 1550000 },
        ],
        store_rankings_currency_note: "completed_value_minor sums StoreOrder.total_minor in KES.",
        category_supply_snapshot: { Phones: 120, Fashion: 340 },
        definitions: {},
      },
      marketplace: {
        key: "marketplace", title: "C. Marketplace intelligence", letter: "C",
        popular_listings: [{ listing_id: "l1", name: "iPhone 13 128GB", category: "Phones", viewers: 88, savers: 20, contacters: 12, score: 44.5 }],
        fast_growing_listings: [{ listing_id: "l2", name: "Solar Power Bank", category: "Electronics", viewers: 31, score: 18.2, previous_score: 9.0, delta: 9.2, growth_pct: 102.2 }],
        trending_listings: [],
        most_contacted_listings: [{ listing_id: "l1", name: "iPhone 13 128GB", category: "Phones", contacters: 12, viewers: 88 }],
        most_saved_listings: [{ listing_id: "l1", name: "iPhone 13 128GB", category: "Phones", savers: 20, viewers: 88 }],
        ranking_formula: "Score weights viewers, savers, contacters.",
        category_demand: [
          { key: "phones", label: "Phones", signal: "hot", supply_live: 120, demand: 180, demand_previous: 150, demand_change_pct: 20, demand_per_listing: 1.5 },
        ],
        county_demand: [
          { key: "nairobi", label: "Nairobi", supply_live: 500, stores: 40, buyer_threads: 95, buyer_threads_previous: 80, buyer_threads_change_pct: 18.75 },
        ],
        category_growth: {},
        organic_vs_featured: [
          { group: "Organic (not currently featured)", featured_flag: false, active_listings_now: 900, listing_views_in_window: 4200, avg_views_per_active_listing: 4.67 },
          { group: "Featured (currently featured)", featured_flag: true, active_listings_now: 50, listing_views_in_window: 1500, avg_views_per_active_listing: 30.0 },
        ],
        search_trends: {
          coverage_started_on: null, available: false, total_searches: null, previous_searches: null,
          zero_result_searches: null, zero_result_rate_pct: null, top_queries: [], zero_result_queries: [], categories: [],
        },
        search_failures: { coverage_started_on: null, zero_result_rate_pct: null, zero_result_searches: null, total_searches: null, top_zero_result_queries: [] },
        definitions: {},
      },
      financial: {
        key: "financial", title: "D. Financial intelligence", letter: "D",
        can_view_financial_records: canViewFinancial,
        metrics: [
          canViewFinancial
            ? makeMetric({ key: "recognised_revenue_minor", label: "Recognised BROKA revenue", value: 2500000, previous: 2000000, unit: "KES minor units" })
            : makeMetric({ key: "recognised_revenue_minor", label: "Recognised BROKA revenue", value: null, previous: null, available: false, unavailable_reason: "Requires can_view_financial_records permission.", unit: "KES minor units" }),
          makeMetric({ key: "actual_operating_expenditure_minor", label: "Actual operating expenditure (invoice-backed)", value: 480000, previous: null, unit: "USD", caption: "Multiple currencies present; see by_currency." }),
          makeMetric({ key: "estimated_operating_expenditure_minor", label: "Estimated operating expenditure (usage-priced)", value: 150000, previous: 140000, unit: "KES minor units" }),
          makeMetric({ key: "unpriced_usage_events", label: "Unpriced usage events (cost unknown, NOT 0)", value: 23, kind: "point", good: "down", caption: "23 AI usage events unpriced" }),
          makeMetric({ key: "payment_failures", label: "Payment failures", value: 5, previous: 3, good: "down" }),
        ],
        revenue: { income_streams: [], currency: canViewFinancial ? "KES" : null },
        cost_breakdown_by_currency: [
          { currency: "KES", estimated_cost_minor: 150000, estimated_services_priced: 4, actual_cost_minor: null, actual_services_with_records: 0, services_total: 6, services_with_usage: 4, input_tokens: 1000, output_tokens: 2000 },
          { currency: "USD", estimated_cost_minor: null, estimated_services_priced: 0, actual_cost_minor: 480000, actual_services_with_records: 2, services_total: 5, services_with_usage: 2, input_tokens: 0, output_tokens: 0 },
        ],
        ai_service_keys: [],
        legacy_platform_cost_ledger: { rows: [{ currency: "KES", estimated_flag: true, amount_minor: 90000 }], note: "NEVER add them together." },
        external_escrow: {
          currency: "KES", unit: "KES (major currency units)",
          created_in_window_count: 18, created_in_window_amount_kes: 540000,
          funded_in_window_count: 12, funded_in_window_amount_kes: 360000,
          currently_open_or_unsettled_count: 9, currently_open_or_unsettled_amount_kes: 270000,
          by_current_status: [{ status: "FUNDED", count: 9, amount_kes: 270000 }],
          warning: escWarning,
        },
        reconciliation_discrepancies: canViewFinancial
          ? { available: true, trial_balance: { balanced: true, total_debits: 12000, total_credits: 12000 }, note: "Canonical ledger trial balance." }
          : { available: false, unavailable_reason: "Requires can_view_financial_records permission." },
        definitions: { separation: "Four distinct measures." },
      },
      zeno: {
        key: "zeno", title: "E. Zeno intelligence", letter: "E",
        metrics: [
          makeMetric({ key: "total_requests", label: "Zeno user questions (all surfaces)", value: 310, previous: 280 }),
          makeMetric({ key: "zeno_admin_latency_avg_ms", label: "Admin Zeno response latency (mean)", value: 1450, previous: null, unit: "ms" }),
        ],
        requests_by_mode: { assistant: 200, buying: 60, admin_jarvis: 50 },
        requests_by_feature: [{ feature: "admin_zeno.chat", calls: 50, succeeded: 48, failed: 2 }],
        model_provider_usage: [
          { provider: "openrouter", service_key: "ai.chat.openrouter", model: "gpt-4o-mini", calls: 50, input_tokens: 50000, output_tokens: 12000, estimated_cost_minor: 120, unpriced_calls: 0, currency: "USD" },
        ],
        provider_errors: [{ provider: "openrouter", service_key: "ai.chat.openrouter", failed_or_rejected: 2, total_events: 50, failure_rate_pct: 4.0 }],
        latency: {
          admin_jarvis_sampled_turns: 48, admin_jarvis_total_assistant_turns_in_window: 48, admin_jarvis_latency_capped_at: 3000,
          p50_ms: 1200, p95_ms: 3100.5, avg_ms: 1450, tools_invoked_total: 130, tool_errors_total: 1,
          synthesis_modes: { model: 40, deterministic: 8 }, turns_by_provider: { openrouter: 48 },
          customer_zeno_latency_available: false,
          customer_zeno_latency_reason: "Customer zeno_turns rows store content, role and created_at only — per-turn response latency is not persisted.",
        },
        costs: { ai_estimated_cost_minor: 120, ai_actual_cost_minor: null, currency: "USD", unpriced_ai_events: 23, input_tokens: 50000, output_tokens: 12000, note: "Estimated and actual costs are separate." },
        engagement: {
          unique_customer_users: 70, previous_unique_customer_users: 64, active_conversations: 90, new_conversations: 45,
          customer_assistant_mode_turns: 200, customer_buying_mode_turns: 60,
          negotiation_ai_via_ai_messages_note: "Negotiation AI replies are counted in feature call sites.",
        },
        coverage_notes: ["Admin Jarvis conversations and turns are retained for 30 days."],
      },
      operational: {
        key: "operational", title: "F. Operational intelligence", letter: "F",
        metrics: [
          makeMetric({ key: "api_availability", label: "API availability (non-5xx)", value: 99.91, previous: 99.8, unit: "percent", kind: "point" }),
          makeMetric({ key: "request_latency_p95_ms", label: "Request latency p95", value: 245, previous: 260, unit: "ms", kind: "point", good: "down" }),
        ],
        coverage: {
          sampling_started_at: "2026-12-01T00:00:00Z", samples: 86400, instances_reporting: 43200, reporting_now_instances: 2,
          unavailable_reason: null, truncated: false,
          pool_live_this_process: { size: 5, checked_out: 1, max_connections: 20 },
          database_probe: integrationHealthFixture.probes[0],
          redis_probe: integrationHealthFixture.probes[1],
        },
        loops: operationsJobsFixture.loops,
        queues: operationsJobsFixture.queues,
        background_metrics: operationsJobsFixture.background_metrics,
        integrations: { summary: { ok: 6, degraded: 1, unavailable: 1, unconfigured: 2 }, probes: integrationHealthFixture.probes, generated_at: "2026-12-25T11:00:00Z", cached: true },
        definitions: { multi_worker: "Summed across ALL API processes from durable ops_samples." },
      },
    },
    not_instrumented: [
      { metric: "customer_zeno_turn_latency", reason: "Per-turn latency is not persisted." },
      { metric: "pre_snapshot_supply_history", reason: "Live supply before snapshots is not reconstructable." },
    ],
  };
}

export const intelligenceHistoricalFixture = {
  generated_at: "2026-12-25T11:00:00Z",
  days: 7,
  from: "2026-12-19",
  to: "2026-12-25",
  previous_from: "2026-12-12",
  previous_to: "2026-12-19",
  series: [
    {
      key: "listing_availability", title: "Listing availability", unit: "listings", coverage_started_on: "2026-12-23",
      source: "platform_daily_snapshots",
      points: [
        { date: "2026-12-19", value: null },
        { date: "2026-12-20", value: null },
        { date: "2026-12-21", value: null },
        { date: "2026-12-22", value: null },
        { date: "2026-12-23", value: 500 },
        { date: "2026-12-24", value: 520 },
        { date: "2026-12-25", value: 540 },
      ],
      extra_series: [],
      comparison: { current_avg: 520, previous_avg: null, change_pct: null },
      note: "Snapshot values exist only for days when a snapshot was captured. Days before the first snapshot are null, never zero.",
    },
    {
      key: "store_activity", title: "Store activity", unit: "new stores/day", coverage_started_on: null,
      source: "stores.created_at + platform_daily_snapshots",
      points: Array.from({ length: 7 }, (_, i) => ({ date: `2026-12-${19 + i}`, value: i })),
      extra_series: [],
      comparison: { current_sum: 21, previous_sum: 10, change_pct: 110 },
      note: "New-store registrations come from store creation timestamps.",
    },
  ],
};

export const snapshotCaptureFixture = {
  snapshot_date: "2026-12-25",
  total_users: 1250,
  active_stores: 42,
  active_listings: 980,
  available_listings: 540,
  listings_by_category: { Phones: 120 },
  stores_by_category: { Phones: 20 },
  source: "manual",
};

export function conversationsListFixture(canViewMessages: boolean) {
  return {
    items: [
      { store_id: "st-1", store_name: "Nairobi Electronics Hub", buyer_id: "buyer-abcdef123456", message_count: 24, ai_message_count: 5, last_message_at: "2026-12-25T10:15:00Z" },
    ],
    total: 1,
    limit: 30,
    offset: 0,
    days: 30,
    can_view_messages: canViewMessages,
    note: "Metadata-only thread overview. Message content is never returned here and requires can_view_order_conversations_admin.",
  };
}

export const conversationThreadFixture = {
  store_id: "st-1",
  buyer_id: "buyer-abcdef123456",
  scope: "Store-wide buyer conversation with this shop (messages are not order-specific).",
  messages: [
    { id: "msg-1", sender_id: "buyer-abcdef123456", role: "buyer", content: "Is this phone still available?", msg_type: "text", via_ai: false, created_at: "2026-12-25T10:00:00Z" },
    { id: "msg-2", sender_id: "seller-1", role: "seller", content: "Yes, it is in stock and sealed.", msg_type: "text", via_ai: true, created_at: "2026-12-25T10:01:00Z" },
  ],
};
