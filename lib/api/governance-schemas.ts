import { z } from "zod";

/**
 * Contracts for administrator governance, MFA/reauth and two-person approvals.
 *
 * Reads are validated strictly enough to catch a broken contract, while
 * additive backend fields stay accepted (`passthrough`) so the dashboard is
 * never taken offline by a compatible server upgrade.
 */

export const LooseObjectSchema = z.object({}).passthrough();
export const LooseArraySchema = z.array(z.unknown());

export const ApprovalSummarySchema = z.object({
  id: z.string(),
  action_type: z.string(),
  target_type: z.string().nullable().optional(),
  target_id: z.string().nullable().optional(),
  status: z.string(),
  reason: z.string(),
  requested_by_id: z.string().nullable().optional(),
  requested_by_name: z.string().nullable().optional(),
  requested_at: z.string().nullable().optional(),
  expires_at: z.string().nullable().optional(),
  decided_by_id: z.string().nullable().optional(),
  decided_by_name: z.string().nullable().optional(),
  decided_at: z.string().nullable().optional(),
  decision_reason: z.string().nullable().optional(),
  executed_at: z.string().nullable().optional(),
  // Present on the full approval record (queue/detail), absent on the compact
  // envelope returned by the staging endpoints.
  payload: z.unknown().optional(),
  previous_state: z.unknown().optional(),
  resulting_state: z.unknown().optional(),
  outcome: z.unknown().optional(),
}).passthrough();
export type ApprovalSummary = z.infer<typeof ApprovalSummarySchema>;

export const ApprovalPendingSchema = z.object({
  ok: z.literal(true),
  approval_required: z.literal(true),
  message: z.string(),
  approval: ApprovalSummarySchema,
}).passthrough();
export type ApprovalPending = z.infer<typeof ApprovalPendingSchema>;

export const AdminAuthStatusSchema = z.object({
  user_id: z.string(),
  is_admin: z.boolean(),
  mfa_enabled: z.boolean(),
  mfa_verified: z.boolean(),
  mfa_status: z.enum(["verified", "challenge", "enroll"]),
  roles: z.array(z.string()),
  direct_permissions: z.array(z.string()),
  permissions: z.array(z.string()),
  recovery_codes_remaining: z.number().int().nonnegative(),
  reauthenticated: z.boolean(),
  reauth_expires_at: z.string().nullable().optional(),
  idle_timeout_seconds: z.number().int().positive(),
  reauth_window_seconds: z.number().int().positive(),
  session_mfa_max_age_seconds: z.number().int().positive(),
  session_id: z.string(),
  session_started_at: z.string().nullable().optional(),
  session_last_active_at: z.string().nullable().optional(),
  session_idle_expires_at: z.string().nullable().optional(),
  mfa_enrolled_at: z.string().nullable().optional(),
  bootstrap_needed: z.boolean().optional(),
  server_time: z.string().optional(),
}).passthrough();
export type AdminAuthStatus = z.infer<typeof AdminAuthStatusSchema>;

export const AdminSessionSchema = z.object({
  id: z.string(),
  user_id: z.string(),
  device_label: z.string(),
  ip_address: z.string().nullable().optional(),
  started_at: z.string().nullable(),
  last_active_at: z.string().nullable(),
  mfa_verified: z.boolean(),
  is_current: z.boolean(),
  status: z.enum(["active", "ended"]),
  ended_at: z.string().nullable().optional(),
  end_reason: z.string().nullable().optional(),
}).passthrough();
export const AdminSessionsSchema = z.object({
  items: z.array(AdminSessionSchema),
  current_session_id: z.string(),
}).passthrough();
export type AdminSession = z.infer<typeof AdminSessionSchema>;

export const GovernanceAdministratorSchema = z.object({
  user_id: z.string(),
  name: z.string(),
  phone: z.string().nullable().optional(),
  email: z.string().nullable().optional(),
  is_admin: z.boolean(),
  created_at: z.string().nullable().optional(),
  roles: z.array(z.object({ id: z.string(), slug: z.string(), name: z.string() })),
  direct_permissions: z.array(z.string()),
  mfa_enabled: z.boolean(),
  mfa_enrolled_at: z.string().nullable().optional(),
  mfa_locked_until: z.string().nullable().optional(),
  idle_timeout_seconds: z.number().nullable().optional(),
}).passthrough();
export type GovernanceAdministrator = z.infer<typeof GovernanceAdministratorSchema>;
export const GovernanceAdministratorsSchema = z.object({
  items: z.array(GovernanceAdministratorSchema),
  total: z.number().int().nonnegative(),
  limit: z.number().int().positive(),
  offset: z.number().int().nonnegative(),
}).passthrough();

export const GovernanceRoleSchema = z.object({
  id: z.string(),
  slug: z.string(),
  name: z.string(),
  description: z.string().nullable().optional(),
  is_system: z.boolean(),
  is_active: z.boolean(),
  permissions: z.array(z.string()),
  assigned_count: z.number().int().nonnegative().optional(),
}).passthrough();
export type GovernanceRole = z.infer<typeof GovernanceRoleSchema>;
export const GovernanceRolesSchema = z.object({
  items: z.array(GovernanceRoleSchema),
  total: z.number().int().nonnegative(),
}).passthrough();

export const GovernancePermissionCatalogSchema = z.object({
  permissions: z.array(z.object({ value: z.string(), name: z.string() })),
}).passthrough();
export type GovernancePermissionCatalog = z.infer<typeof GovernancePermissionCatalogSchema>;

export const GovernanceSecuritySettingsSchema = z.object({
  settings: z.object({
    idle_timeout_seconds: z.number().int().positive(),
    reauth_window_seconds: z.number().int().positive(),
    session_mfa_max_age_seconds: z.number().int().positive(),
    two_person_broadcast_threshold: z.number().int().positive(),
    approval_ttl_seconds: z.number().int().positive(),
  }),
  updated_at: z.string().nullable().optional(),
  updated_by: z.string().nullable().optional(),
  note: z.string().optional(),
}).passthrough();
export type GovernanceSecuritySettings = z.infer<typeof GovernanceSecuritySettingsSchema>;

export const GovernanceApprovalsSchema = z.object({
  items: z.array(ApprovalSummarySchema),
  total: z.number().int().nonnegative().optional(),
}).passthrough();

// ── Mutation response contracts ───────────────────────────────────────────────

// Every sensitive governance action answers HTTP 202 with an approval request
// (`approval_required: true`). A server may also execute an action immediately
// (for example when the two-person requirement does not apply), so callers must
// accept either shape and must never treat "accepted" as "done".
export const ApprovalExecutedSchema = z.object({
  ok: z.literal(true),
  status: z.literal("executed"),
  approval: ApprovalSummarySchema,
  result: z.unknown().optional(),
  replayed: z.boolean().optional(),
}).passthrough();
export type ApprovalExecuted = z.infer<typeof ApprovalExecutedSchema>;

export const ApprovalOutcomeSchema = z.union([ApprovalPendingSchema, ApprovalExecutedSchema]);
export type ApprovalOutcome = z.infer<typeof ApprovalOutcomeSchema>;

export const ApprovalDecisionSchema = z.object({
  ok: z.literal(true),
  approval: ApprovalSummarySchema,
}).passthrough();

export const AdminSessionRevokeSchema = z.object({
  ok: z.literal(true),
  session_id: z.string(),
  revoked: z.boolean(),
  already_ended: z.boolean(),
}).passthrough();

export const AdminBootstrapSchema = z.object({
  ok: z.literal(true),
  user_id: z.string(),
  role: z.string(),
  next_step: z.string(),
  mfa_enrollment_required: z.boolean(),
}).passthrough();

export const MfaEnrollStartSchema = z.object({
  secret: z.string(),
  otpauth_uri: z.string(),
  issuer: z.string(),
  digits: z.number().int().positive(),
  period: z.number().int().positive(),
}).passthrough();

export const MfaEnrollVerifySchema = z.object({
  ok: z.literal(true),
  mfa_enabled: z.boolean(),
  mfa_verified: z.boolean(),
  // Shown exactly once; only hashes are stored server-side.
  recovery_codes: z.array(z.string()),
  recovery_codes_remaining: z.number().int().nonnegative(),
}).passthrough();

export const MfaVerifySchema = z.object({
  ok: z.literal(true),
  mfa_verified: z.boolean(),
  recovery_codes_remaining: z.number().int().nonnegative(),
}).passthrough();

export const MfaRecoveryCodesSchema = z.object({
  ok: z.literal(true),
  recovery_codes: z.array(z.string()),
  recovery_codes_remaining: z.number().int().nonnegative(),
}).passthrough();

export const AdminReauthSchema = z.object({
  ok: z.literal(true),
  reauthenticated: z.boolean(),
  reauthenticated_at: z.string(),
  reauth_expires_at: z.string(),
  recovery_codes_remaining: z.number().int().nonnegative(),
}).passthrough();

export const AdminSessionsRevokedSchema = z.object({
  ok: z.literal(true),
  user_id: z.string(),
  ended_sessions: z.number().int().nonnegative(),
}).passthrough();

// Backend error codes that the dashboard acts on instead of only displaying.
export const MFA_ENROLLMENT_REQUIRED = "MFA_ENROLLMENT_REQUIRED";
export const MFA_REQUIRED = "MFA_REQUIRED";
export const REAUTH_REQUIRED = "REAUTH_REQUIRED";
export const SELF_APPROVAL_FORBIDDEN = "SELF_APPROVAL_FORBIDDEN";
export const IDEMPOTENCY_KEY_REQUIRED = "IDEMPOTENCY_KEY_REQUIRED";
export const IDEMPOTENCY_PAYLOAD_CONFLICT = "IDEMPOTENCY_PAYLOAD_CONFLICT";

export const ADMIN_SECURITY_ERROR_CODES: ReadonlySet<string> = new Set([
  MFA_ENROLLMENT_REQUIRED,
  MFA_REQUIRED,
  REAUTH_REQUIRED,
  SELF_APPROVAL_FORBIDDEN,
  IDEMPOTENCY_KEY_REQUIRED,
  IDEMPOTENCY_PAYLOAD_CONFLICT,
]);

// Fixed wording for the security codes the dashboard understands, used when
// the backend response carries no readable detail string.
export const ADMIN_SECURITY_ERROR_MESSAGES: Readonly<Record<string, string>> = {
  [MFA_ENROLLMENT_REQUIRED]: "Multi-factor authentication enrollment is required before using administration tools.",
  [MFA_REQUIRED]: "Multi-factor authentication verification is required for this session.",
  [REAUTH_REQUIRED]: "This sensitive action requires recent reauthentication (password and verification code).",
  [SELF_APPROVAL_FORBIDDEN]: "You cannot approve your own approval request. A second authorised administrator must decide.",
  [IDEMPOTENCY_KEY_REQUIRED]: "This operation requires an idempotency key.",
  [IDEMPOTENCY_PAYLOAD_CONFLICT]: "This idempotency key was already used for a different request.",
};

export function isMfaChallengeCode(code: unknown): boolean {
  return code === MFA_REQUIRED || code === MFA_ENROLLMENT_REQUIRED;
}

// ── Mutation request contracts ────────────────────────────────────────────────

export const BootstrapInSchema = z.object({
  phone: z.string().min(6).max(32),
  password: z.string().min(1).max(128),
  bootstrap_token: z.string().min(8).max(256),
}).strict();

export const MfaPasswordInSchema = z.object({ password: z.string().min(1).max(128) }).strict();
export const MfaCodeInSchema = z.object({ code: z.string().min(4).max(32) }).strict();
export const ReauthInSchema = z.object({
  password: z.string().min(1).max(128),
  code: z.string().min(4).max(32),
}).strict();
export const ReasonOnlyInSchema = z.object({ reason: z.string().max(500).optional() }).strict();
export const ReasonRequiredInSchema = z.object({ reason: z.string().min(3).max(500) }).strict();

export const RoleSaveInSchema = z.object({
  role_id: z.string().max(64).nullable().optional(),
  slug: z.string().max(64).nullable().optional(),
  name: z.string().min(1).max(120),
  description: z.string().max(500).nullable().optional(),
  permissions: z.array(z.string().max(80)).max(120),
  is_active: z.boolean().optional(),
  reason: z.string().min(3).max(500),
}).strict();

export const RoleAssignInSchema = z.object({
  role_ids: z.array(z.string().max(64)).max(50),
  reason: z.string().min(3).max(500),
}).strict();

export const DirectPermissionsInSchema = z.object({
  permissions: z.array(z.string().max(80)).max(120),
  mode: z.enum(["set", "add", "remove"]).optional(),
  reason: z.string().min(3).max(500),
}).strict();

export const MassRestrictInSchema = z.object({
  user_ids: z.array(z.string().max(64)).min(1).max(500),
  action: z.enum(["restrict", "suspend"]),
  duration: z.enum(["24h", "7d", "30d", "permanent"]).nullable().optional(),
  expected_versions: z.record(z.string(), z.number().int()).optional(),
  reason: z.string().min(3).max(500),
}).strict();

export const SecuritySettingsInSchema = z.object({
  idle_timeout_seconds: z.number().int().positive().max(86400).optional(),
  reauth_window_seconds: z.number().int().positive().max(7200).optional(),
  session_mfa_max_age_seconds: z.number().int().positive().max(259200).optional(),
  two_person_broadcast_threshold: z.number().int().positive().max(1000000).optional(),
  approval_ttl_seconds: z.number().int().positive().max(86400).optional(),
  reason: z.string().min(3).max(500),
}).strict();

export const DecisionInSchema = z.object({ reason: z.string().max(500).optional() }).strict();
export const RevokeSessionsInSchema = z.object({ reason: z.string().min(3).max(500) }).strict();

export const ResolveIncidentInSchema = z.object({
  resolution_note: z.string().min(5).max(1000),
}).strict();

// ── Escrow provider directory admin contracts ───────────────────────────────

export const EscrowProviderCreateInSchema = z.object({
  record: z.object({}).passthrough(),
  reason: z.string().min(5).max(500),
}).strict();

export const EscrowProviderEditInSchema = z.object({
  patch: z.object({}).passthrough(),
  reason: z.string().min(5).max(500),
  expected_version: z.number().int().nonnegative().optional(),
  source_url: z.string().max(500).nullable().optional(),
  source_note: z.string().max(500).nullable().optional(),
}).strict();

export const EscrowProviderReviewInSchema = z.object({
  area: z.enum(["identity", "terms", "pricing", "operational"]),
  outcome: z.enum(["verified", "passed", "failed", "pending"]),
  reason: z.string().min(5).max(500),
  verified_on: z.string().max(32).nullable().optional(),
  next_review: z.string().max(32).nullable().optional(),
  source_url: z.string().max(500).nullable().optional(),
  source_note: z.string().max(500).nullable().optional(),
  expected_version: z.number().int().nonnegative().optional(),
}).strict();

export const EscrowProviderStatusInSchema = z.object({
  status: z.enum(["under_review", "approved", "suspended", "rejected"]),
  reason: z.string().min(5).max(500),
  public_notice: z.string().max(500).nullable().optional(),
  expected_version: z.number().int().nonnegative().optional(),
}).strict();

// ── Phase 3: global search, settings and contextual assistant ──────────────

const SafeRelativeHrefSchema = z.string().min(1).max(512).refine(
  (value) => value.startsWith("/") && !value.startsWith("//"),
  { message: "href must be a relative dashboard path" },
);

export const AdminSearchResultItemSchema = z.object({
  id: z.string().max(128),
  title: z.string().max(300),
  subtitle: z.string().max(300),
  badge: z.string().max(80),
  href: SafeRelativeHrefSchema,
}).strict();

export const AdminSearchGroupSchema = z.object({
  key: z.string().max(40),
  label: z.string().max(80),
  items: z.array(AdminSearchResultItemSchema).max(20),
  has_more: z.boolean(),
}).strict();

export const AdminSearchResponseSchema = z.object({
  query: z.string().max(100),
  generated_at: z.string(),
  groups: z.array(AdminSearchGroupSchema).max(20),
  searched_groups: z.array(z.string().max(80)),
  restricted_groups: z.array(z.string().max(80)),
}).strict();
export type AdminSearchResponse = z.infer<typeof AdminSearchResponseSchema>;

export const UiPreferencesSchema = z.object({
  density: z.enum(["comfortable", "compact"]),
  reduce_motion: z.boolean(),
  show_assistant_prompts: z.boolean(),
}).strict();
export type UiPreferences = z.infer<typeof UiPreferencesSchema>;

export const UiPreferencesOutSchema = z.object({
  preferences: UiPreferencesSchema,
  updated_at: z.string().nullable(),
}).strict();

export const UiPreferencesInSchema = z.object({
  density: z.enum(["comfortable", "compact"]).optional(),
  reduce_motion: z.boolean().optional(),
  show_assistant_prompts: z.boolean().optional(),
}).strict().refine((value) => Object.keys(value).length > 0, { message: "Provide at least one preference" });

export const AdminProfileInSchema = z.object({
  display_name: z.string().trim().min(2).max(80),
}).strict();

export const AdminProfileOutSchema = z.object({
  user_id: z.string(),
  display_name: z.string(),
  updated: z.boolean(),
}).strict();

export const PlatformConfigFactSchema = z.object({
  key: z.string(),
  label: z.string(),
  group: z.string(),
  value: z.union([z.string(), z.boolean(), z.number()]),
  kind: z.enum(["text", "bool", "number"]),
}).strict();

export const PlatformConfigOutSchema = z.object({
  server_controlled: z.literal(true),
  editable_here: z.literal(false),
  generated_at: z.string(),
  note: z.string(),
  facts: z.array(PlatformConfigFactSchema),
}).strict();

export const NotificationPreferenceEntrySchema = z.object({
  enabled: z.boolean(),
  chosen: z.boolean(),
  category: z.string(),
}).strict();

export const NotificationPrefsOutSchema = z.object({
  preferences: z.object({
    order_sms: NotificationPreferenceEntrySchema,
    message_reminder_sms: NotificationPreferenceEntrySchema,
    browser_push: NotificationPreferenceEntrySchema,
    marketing_sms: NotificationPreferenceEntrySchema,
    marketing_email: NotificationPreferenceEntrySchema,
    announcement_email: NotificationPreferenceEntrySchema,
  }).strict(),
  browsers: z.array(z.object({
    id: z.string(),
    label: z.string(),
    created_at: z.string().nullable(),
    last_notified_at: z.string().nullable(),
    this_session: z.boolean(),
  }).strict()),
  web_push: z.object({ available: z.boolean() }).strict(),
  marketing_defaults: z.boolean(),
}).strict();
export type NotificationPrefsOut = z.infer<typeof NotificationPrefsOutSchema>;

export const NotificationPreferencesInSchema = z.object({
  order_sms: z.boolean().optional(),
  message_reminder_sms: z.boolean().optional(),
  browser_push: z.boolean().optional(),
  marketing_sms: z.boolean().optional(),
  marketing_email: z.boolean().optional(),
  announcement_email: z.boolean().optional(),
}).strict().refine((value) => Object.keys(value).length > 0, { message: "Provide at least one preference" });

export const AssistantAnswerInSchema = z.object({
  question: z.string().trim().min(1).max(300),
}).strict();

export const AssistantAnswerOutSchema = z.object({
  question: z.string(),
  intent: z.string(),
  refused: z.boolean(),
  answer: z.string(),
  points: z.array(z.string()),
  citations: z.array(z.object({
    label: z.string(),
    value: z.string(),
    period: z.string(),
    definition: z.string(),
    source: z.string(),
    href: z.string(),
  }).passthrough()),
  limitations: z.array(z.string()),
  links: z.array(z.object({ label: z.string(), href: SafeRelativeHrefSchema }).strict()),
  generated_at: z.string(),
}).passthrough();
export type AssistantAnswer = z.infer<typeof AssistantAnswerOutSchema>;
