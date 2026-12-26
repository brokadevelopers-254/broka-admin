import { NextResponse } from "next/server";
import type { ZodType } from "zod";

import { refreshAccessToken } from "@/lib/api/auth";
import { hasDotSegment, isSafeAdminPath, isStreamPath, resourceForPath, validateAdminResource } from "@/lib/api/admin";
import { BrokaApiError, parseUnknownJson, publicErrorMessage, upstreamFetch, upstreamStream } from "@/lib/api/client";
import { expireSessionCookies } from "@/lib/auth/cookies";
import { applyRefreshedCookies, readSessionTokens, type RefreshedTokens, type SessionTokens } from "@/lib/auth/session-tokens";
import { readBoundedJsonBody } from "@/lib/http/bounded-body";
import { requireSameOrigin } from "@/lib/security/csrf";
import {
  AlertAcknowledgeInSchema,
  AlertAssignInSchema,
  AlertCreateInSchema,
  AlertEvaluationResultSchema,
  AlertResolveInSchema,
  AlertSchema,
  SnapshotCaptureOutSchema,
  AudiencePreviewInSchema,
  AudiencePreviewOutSchema,
  CommunicationCreateInSchema,
  CommunicationUpdateInSchema,
  ScheduleInSchema,
  ReasonInSchema,
  RetryInSchema,
  CommunicationOutSchema,
  PublishOutSchema,
  RetryOutSchema,
  ProductionCostEntryInSchema,
  ProductionCostEntryPatchSchema,
  ProductionCostEntryMutationResponseSchema,
  ProductionCostPricingInSchema,
  ProductionCostPricingPatchSchema,
  ProductionCostPricingMutationResponseSchema,
} from "@/lib/api/schemas";
import {
  FeedbackAdminItemSchema,
  FeedbackTriageInSchema,
  ReportDetailSchema,
  ReportGenerateInSchema,
} from "@/lib/api/intelligence-schemas";
import { MarketScanResultSchema } from "@/lib/api/market-schemas";
import { AnswerSchema, AskInSchema } from "@/lib/api/assistant-schemas";
import { ZenoChatRequestSchema, ZenoChatResponseSchema, ZenoDeleteResultSchema } from "@/lib/api/jarvis-schemas";
import { isZenoResource, zenoFailureResponse, zenoInvalidQueryResponse, zenoReadQuery } from "@/lib/api/zeno-proxy";
import {
  DefinitionDeletedSchema,
  DefinitionInSchema,
  DefinitionPatchSchema,
  DefinitionSchema,
  PreviewSchema,
  RunDetailSchema,
  RunInSchema,
  SpecInSchema,
} from "@/lib/api/report-builder-schemas";
import {
  AdminEmailSendInSchema,
  AdminEmailSendOutSchema,
  EMAIL_ERROR_CODES,
} from "@/lib/api/email-schemas";
import {
  EmailBroadcastInSchema,
  NOTIFICATION_ERROR_CODES,
  NotificationBroadcastSchema,
  NotificationPreviewInSchema,
  NotificationPreviewOutSchema,
  NotificationSenderSchema,
  NotificationTestInSchema,
  NotificationTestOutSchema,
  RecipientLookupInSchema,
  RecipientLookupOutSchema,
  SenderOtpOutSchema,
  SenderRemovedSchema,
  SenderRequestInSchema,
  SenderUpdateInSchema,
  SenderVerifyInSchema,
  SmsBroadcastInSchema,
} from "@/lib/api/notification-schemas";
import {
  ADMIN_SECURITY_ERROR_CODES,
  ADMIN_SECURITY_ERROR_MESSAGES,
  AdminBootstrapSchema,
  AdminReauthSchema,
  AdminSessionRevokeSchema,
  AdminSessionsRevokedSchema,
  ApprovalDecisionSchema,
  ApprovalOutcomeSchema,
  BootstrapInSchema,
  DecisionInSchema,
  DirectPermissionsInSchema,
  MassRestrictInSchema,
  MfaCodeInSchema,
  MfaEnrollStartSchema,
  MfaEnrollVerifySchema,
  MfaPasswordInSchema,
  MfaRecoveryCodesSchema,
  MfaVerifySchema,
  ReasonOnlyInSchema,
  ReauthInSchema,
  RoleAssignInSchema,
  RoleSaveInSchema,
  SecuritySettingsInSchema,
  UiPreferencesInSchema,
  UiPreferencesOutSchema,
  AdminProfileInSchema,
  AdminProfileOutSchema,
  NotificationPreferencesInSchema,
  NotificationPrefsOutSchema,
  AssistantAnswerInSchema,
  AssistantAnswerOutSchema,
} from "@/lib/api/governance-schemas";

import {
  EscrowCreateInSchema,
  EscrowEditInSchema,
  EscrowProviderAdminSchema,
  EscrowReviewInSchema,
  EscrowStatusInSchema,
  EscrowStatusOutSchema,
  FeaturedCreateInSchema,
  FeaturedMutationOutSchema,
  FeaturedRemoveInSchema,
  ListingActionInSchema,
  ListingActionOutSchema,
  OrderActionInSchema,
  OrderActionOutSchema,
  StoreActionInSchema,
  StoreActionOutSchema,
} from "@/lib/api/marketplace-schemas";
export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const MAX_PAYLOAD_BYTES = 512 * 1024; // 512KB

function clearSession(response: NextResponse) {
  return expireSessionCookies(response);
}

function missingAccessResponse(session: SessionTokens, id: string) {
  // A refresh cookie is still held but its renewal failed temporarily
  // (timeout, network, 429 or 5xx). That is not a 401: answering 401 here
  // made callers believe the session had ended even though every cookie
  // was still valid. Keep cookies and report a retryable 503 instead.
  if (session.refreshToken && !session.refreshRejected) {
    return NextResponse.json(
      { code: "backend_unavailable", message: "Unable to renew your session right now. Your sign-in has been kept; please retry shortly.", request_id: id },
      { status: 503, headers: { "X-Request-ID": id, "Cache-Control": "no-store" } },
    );
  }
  const response = NextResponse.json(
    { code: "unauthorized", message: "Authentication required.", request_id: id },
    { status: 401, headers: { "X-Request-ID": id, "Cache-Control": "no-store" } },
  );
  return session.refreshRejected ? clearSession(response) : response;
}

function requestId(request: Request) {
  const supplied = request.headers.get("x-request-id")?.trim();
  return supplied && /^[A-Za-z0-9._-]{8,128}$/.test(supplied) ? supplied : crypto.randomUUID();
}

function totalCount(response: Response): string | null {
  const value = response.headers.get("x-total-count")?.trim();
  if (!value || !/^\d+$/.test(value)) return null;
  const count = Number(value);
  return Number.isSafeInteger(count) ? String(count) : null;
}

type MutationOperation = {
  method: "POST" | "PATCH" | "DELETE";
  pattern: RegExp;
  requestSchema: ZodType | null;
  responseSchema: ZodType;
  requiresIdempotencyKey?: boolean;
  // "zeno": the failure is classified by lib/api/zeno-proxy.ts. Only its
  // approved codes reach the browser, with the messages written there.
  errorPolicy?: "zeno";
  // Error codes the backend gives this operation's failures, each with a
  // fixed message the backend writes. A failure body that carries one of
  // these is relayed - code and message - whatever its status, 5xx included.
  // Without this a 5xx body is never passed on (it can hold a stack trace or
  // an internal payload); the allowlist is what lets "the email provider
  // refused the sender" reach an administrator instead of "temporarily
  // unavailable". Anything else, and any body without a listed code, is
  // still replaced by the generic message.
  relayErrorCodes?: ReadonlySet<string>;
};

const EMAIL_ERROR_CODE_SET: ReadonlySet<string> = new Set(EMAIL_ERROR_CODES);
const NOTIFICATION_ERROR_CODE_SET: ReadonlySet<string> = new Set(NOTIFICATION_ERROR_CODES);
// A broadcast or sender id: the backend's UUID strings.
const NOTIFICATION_ID = "[A-Za-z0-9-]{1,64}";
// A user, approval or session id: one path segment, never a dot segment.
const RECORD_ID = "[A-Za-z0-9._:-]{1,128}";

const MUTATION_OPERATIONS: MutationOperation[] = [
  {
    method: "POST",
    pattern: /^admin\/communications\/preview$/,
    requestSchema: AudiencePreviewInSchema,
    responseSchema: AudiencePreviewOutSchema,
  },
  {
    method: "POST",
    pattern: /^admin\/alerts$/,
    requestSchema: AlertCreateInSchema,
    responseSchema: AlertSchema,
    requiresIdempotencyKey: false,
  },
  {
    method: "POST",
    pattern: /^admin\/alerts\/([A-Za-z0-9._-]+)\/acknowledge$/,
    requestSchema: AlertAcknowledgeInSchema,
    responseSchema: AlertSchema,
    requiresIdempotencyKey: true,
  },
  {
    // Resolution is naturally idempotent on the backend; notes/reason are
    // optional and validated against the strict body schema.
    method: "POST",
    pattern: /^admin\/alerts\/([A-Za-z0-9._-]+)\/resolve$/,
    requestSchema: AlertResolveInSchema,
    responseSchema: AlertSchema,
    requiresIdempotencyKey: false,
  },
  {
    // Assignment overwrites one column with a validated admin id (or null to
    // unassign): repeating the same value produces the same state.
    method: "POST",
    pattern: /^admin\/alerts\/([A-Za-z0-9._-]+)\/assign$/,
    requestSchema: AlertAssignInSchema,
    responseSchema: AlertSchema,
    requiresIdempotencyKey: false,
  },
  {
    // Runs the deduplicating operational alert checks. Safe to re-run.
    method: "POST",
    pattern: /^admin\/alerts\/evaluate$/,
    requestSchema: null,
    responseSchema: AlertEvaluationResultSchema,
    requiresIdempotencyKey: false,
  },
  {
    // Idempotent upsert of today's UTC platform snapshot (one row per day).
    method: "POST",
    pattern: /^admin\/intelligence\/snapshots\/capture$/,
    requestSchema: null,
    responseSchema: SnapshotCaptureOutSchema,
    requiresIdempotencyKey: false,
  },
  // A draft is created with server-enforced DB idempotency: the draft, its
  // audit row and the idempotency record commit in one transaction, so a retry
  // after a lost answer replays the stored 201 instead of creating a second
  // draft. The backend requires the key; demand it here too.
  {
    method: "POST",
    pattern: /^admin\/communications$/,
    requestSchema: CommunicationCreateInSchema,
    responseSchema: CommunicationOutSchema,
    requiresIdempotencyKey: true,
  },
  // Production cost entry creation has the same transactional idempotency
  // requirement as communications drafts.
  {
    method: "POST",
    pattern: /^admin\/revenue\/costs\/entries$/,
    requestSchema: ProductionCostEntryInSchema,
    responseSchema: ProductionCostEntryMutationResponseSchema,
    requiresIdempotencyKey: true,
  },
  {
    method: "PATCH",
    pattern: /^admin\/revenue\/costs\/entries\/(\d+)$/,
    requestSchema: ProductionCostEntryPatchSchema,
    responseSchema: ProductionCostEntryMutationResponseSchema,
  },
  {
    method: "POST",
    pattern: /^admin\/revenue\/costs\/pricing$/,
    requestSchema: ProductionCostPricingInSchema,
    responseSchema: ProductionCostPricingMutationResponseSchema,
    requiresIdempotencyKey: true,
  },
  {
    method: "PATCH",
    pattern: /^admin\/revenue\/costs\/pricing\/(\d+)$/,
    requestSchema: ProductionCostPricingPatchSchema,
    responseSchema: ProductionCostPricingMutationResponseSchema,
  },
  {
    method: "PATCH",
    pattern: /^admin\/communications\/([A-Za-z0-9._-]+)$/,
    requestSchema: CommunicationUpdateInSchema,
    responseSchema: CommunicationOutSchema,
  },
  {
    method: "POST",
    pattern: /^admin\/communications\/([A-Za-z0-9._-]+)\/schedule$/,
    requestSchema: ScheduleInSchema,
    responseSchema: CommunicationOutSchema,
  },
  {
    method: "POST",
    pattern: /^admin\/communications\/([A-Za-z0-9._-]+)\/publish$/,
    requestSchema: null,
    responseSchema: PublishOutSchema,
  },
  {
    method: "POST",
    pattern: /^admin\/communications\/([A-Za-z0-9._-]+)\/cancel$/,
    requestSchema: ReasonInSchema,
    responseSchema: CommunicationOutSchema,
  },
  {
    method: "POST",
    pattern: /^admin\/communications\/([A-Za-z0-9._-]+)\/complete$/,
    requestSchema: ReasonInSchema,
    responseSchema: CommunicationOutSchema,
  },
  {
    method: "POST",
    pattern: /^admin\/communications\/([A-Za-z0-9._-]+)\/recipients\/retry$/,
    requestSchema: RetryInSchema,
    responseSchema: RetryOutSchema,
  },
  // Complaint triage: status and/or a reply the user sees (and is pushed).
  // Setting a state is naturally idempotent, so no key is demanded.
  {
    method: "PATCH",
    pattern: /^admin\/feedback\/([A-Za-z0-9-]+)$/,
    requestSchema: FeedbackTriageInSchema,
    responseSchema: FeedbackAdminItemSchema,
  },
  // Run the anomaly scan: raises deduplicated alerts only, never changes an
  // account or payment. Re-running is naturally idempotent.
  {
    method: "POST",
    pattern: /^admin\/intelligence\/market\/anomalies\/scan$/,
    requestSchema: null,
    responseSchema: MarketScanResultSchema,
  },
  // Build or rebuild one closed period's founder report: an upsert.
  {
    method: "POST",
    pattern: /^admin\/reports\/generate$/,
    requestSchema: ReportGenerateInSchema,
    responseSchema: ReportDetailSchema,
  },
  // The report builder. A preview stores nothing; a run, a regeneration and a
  // saved report's run each write a new archived run (a regeneration never
  // overwrites the one it rebuilds). Saved reports change only with the
  // version the administrator read (409 otherwise), and deletion is a POST
  // because this proxy exposes no DELETE.
  {
    method: "POST",
    pattern: /^admin\/report-builder\/preview$/,
    requestSchema: SpecInSchema,
    responseSchema: PreviewSchema,
  },
  {
    method: "POST",
    pattern: /^admin\/report-builder\/runs$/,
    requestSchema: RunInSchema,
    responseSchema: RunDetailSchema,
  },
  {
    method: "POST",
    pattern: /^admin\/report-builder\/runs\/([A-Za-z0-9-]+)\/regenerate$/,
    requestSchema: null,
    responseSchema: RunDetailSchema,
  },
  {
    method: "POST",
    pattern: /^admin\/report-builder\/definitions$/,
    requestSchema: DefinitionInSchema,
    responseSchema: DefinitionSchema,
  },
  {
    method: "PATCH",
    pattern: /^admin\/report-builder\/definitions\/([A-Za-z0-9-]+)$/,
    requestSchema: DefinitionPatchSchema,
    responseSchema: DefinitionSchema,
  },
  {
    method: "POST",
    pattern: /^admin\/report-builder\/definitions\/([A-Za-z0-9-]+)\/delete$/,
    requestSchema: null,
    responseSchema: DefinitionDeletedSchema,
  },
  {
    method: "POST",
    pattern: /^admin\/report-builder\/definitions\/([A-Za-z0-9-]+)\/run$/,
    requestSchema: null,
    responseSchema: RunDetailSchema,
  },
  // The Intelligence Assistant: one question, one read-only answer. The question
  // is checked against a strict schema here, and nothing is stored or changed.
  {
    method: "POST",
    pattern: /^admin\/assistant\/ask$/,
    requestSchema: AskInSchema,
    responseSchema: AnswerSchema,
  },
  // Administrator SMS and email broadcasts (backend api/domains/admin_notifications).
  // Contacts travel in these bodies, never in a URL. Queuing a broadcast
  // requires a key: a retry after a lost answer must never queue it twice.
  {
    method: "POST",
    pattern: /^admin\/notifications\/preview$/,
    requestSchema: NotificationPreviewInSchema,
    responseSchema: NotificationPreviewOutSchema,
    relayErrorCodes: NOTIFICATION_ERROR_CODE_SET,
  },
  {
    method: "POST",
    pattern: /^admin\/notifications\/recipients\/lookup$/,
    requestSchema: RecipientLookupInSchema,
    responseSchema: RecipientLookupOutSchema,
    relayErrorCodes: NOTIFICATION_ERROR_CODE_SET,
  },
  {
    method: "POST",
    pattern: /^admin\/notifications\/test$/,
    requestSchema: NotificationTestInSchema,
    responseSchema: NotificationTestOutSchema,
    relayErrorCodes: NOTIFICATION_ERROR_CODE_SET,
  },
  {
    method: "POST",
    pattern: /^admin\/notifications\/sms$/,
    requestSchema: SmsBroadcastInSchema,
    responseSchema: NotificationBroadcastSchema,
    requiresIdempotencyKey: true,
    relayErrorCodes: NOTIFICATION_ERROR_CODE_SET,
  },
  {
    method: "POST",
    pattern: /^admin\/notifications\/email$/,
    requestSchema: EmailBroadcastInSchema,
    responseSchema: NotificationBroadcastSchema,
    requiresIdempotencyKey: true,
    relayErrorCodes: NOTIFICATION_ERROR_CODE_SET,
  },
  {
    method: "POST",
    pattern: new RegExp(`^admin/notifications/${NOTIFICATION_ID}/cancel$`),
    requestSchema: null,
    responseSchema: NotificationBroadcastSchema,
    relayErrorCodes: NOTIFICATION_ERROR_CODE_SET,
  },
  {
    method: "POST",
    pattern: /^admin\/notifications\/senders\/request$/,
    requestSchema: SenderRequestInSchema,
    responseSchema: SenderOtpOutSchema,
    relayErrorCodes: NOTIFICATION_ERROR_CODE_SET,
  },
  {
    method: "POST",
    pattern: /^admin\/notifications\/senders\/verify$/,
    requestSchema: SenderVerifyInSchema,
    responseSchema: NotificationSenderSchema,
    relayErrorCodes: NOTIFICATION_ERROR_CODE_SET,
  },
  {
    method: "PATCH",
    pattern: new RegExp(`^admin/notifications/senders/${NOTIFICATION_ID}$`),
    requestSchema: SenderUpdateInSchema,
    responseSchema: NotificationSenderSchema,
    relayErrorCodes: NOTIFICATION_ERROR_CODE_SET,
  },
  {
    method: "POST",
    pattern: new RegExp(`^admin/notifications/senders/${NOTIFICATION_ID}/remove$`),
    requestSchema: null,
    responseSchema: SenderRemovedSchema,
    relayErrorCodes: NOTIFICATION_ERROR_CODE_SET,
  },
  // Email Reply: one message to one address from the BROKA admin address. The
  // request schema is strict and names no sender, Reply-To or HTML, so none
  // can be supplied. An email cannot be recalled, so a key is required: a
  // retry of a send the dashboard timed out on must not become a second email.
  {
    method: "POST",
    pattern: /^admin\/email\/send$/,
    requestSchema: AdminEmailSendInSchema,
    responseSchema: AdminEmailSendOutSchema,
    requiresIdempotencyKey: true,
    relayErrorCodes: EMAIL_ERROR_CODE_SET,
  },
  // Jarvis Mode: one investigation turn. It runs approved read-only analytics
  // tools and stores the question and its answer. Nothing else changes.
  {
    method: "POST",
    pattern: /^admin\/zeno\/chat$/,
    requestSchema: ZenoChatRequestSchema,
    responseSchema: ZenoChatResponseSchema,
    errorPolicy: "zeno",
  },
  // Deleting one of the administrator's own investigations. This is the only
  // DELETE the proxy forwards. Any other DELETE path is refused as not allowlisted.
  {
    method: "DELETE",
    pattern: /^admin\/zeno\/conversations\/[0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{12}$/,
    requestSchema: null,
    responseSchema: ZenoDeleteResultSchema,
    errorPolicy: "zeno",
  },
  // ── Administrator security, MFA and governance (Phase 1) ──────────────────
  // The /admin/auth/* routes are how an administrator enrolls TOTP, completes
  // a session challenge, regenerates recovery codes and steps up for a
  // sensitive action. They are the only admin routes a session may call before
  // MFA is verified. Every credential travels in the body, never the URL.
  {
    method: "POST",
    pattern: /^admin\/auth\/bootstrap$/,
    requestSchema: BootstrapInSchema,
    responseSchema: AdminBootstrapSchema,
    relayErrorCodes: ADMIN_SECURITY_ERROR_CODES,
  },
  {
    method: "POST",
    pattern: /^admin\/auth\/mfa\/enroll\/start$/,
    requestSchema: MfaPasswordInSchema,
    responseSchema: MfaEnrollStartSchema,
    relayErrorCodes: ADMIN_SECURITY_ERROR_CODES,
  },
  {
    method: "POST",
    pattern: /^admin\/auth\/mfa\/enroll\/verify$/,
    requestSchema: MfaCodeInSchema,
    responseSchema: MfaEnrollVerifySchema,
    relayErrorCodes: ADMIN_SECURITY_ERROR_CODES,
  },
  {
    method: "POST",
    pattern: /^admin\/auth\/mfa\/verify$/,
    requestSchema: MfaCodeInSchema,
    responseSchema: MfaVerifySchema,
    relayErrorCodes: ADMIN_SECURITY_ERROR_CODES,
  },
  {
    method: "POST",
    pattern: /^admin\/auth\/mfa\/recovery-codes$/,
    requestSchema: MfaPasswordInSchema,
    responseSchema: MfaRecoveryCodesSchema,
    relayErrorCodes: ADMIN_SECURITY_ERROR_CODES,
  },
  {
    method: "POST",
    pattern: /^admin\/auth\/reauth$/,
    requestSchema: ReauthInSchema,
    responseSchema: AdminReauthSchema,
    relayErrorCodes: ADMIN_SECURITY_ERROR_CODES,
  },
  {
    method: "POST",
    pattern: new RegExp(`^admin/auth/sessions/${RECORD_ID}/revoke$`),
    requestSchema: ReasonOnlyInSchema,
    responseSchema: AdminSessionRevokeSchema,
    relayErrorCodes: ADMIN_SECURITY_ERROR_CODES,
  },
  // Sensitive governance actions are staged for a second administrator and
  // answer 202 with `approval_required: true`. The response contract accepts
  // either that pending envelope or an immediate execution, so "accepted for
  // review" can never be mistaken for "done". Every one demands an idempotency
  // key: a retry after a lost 202 must not queue a second approval request.
  {
    method: "POST",
    pattern: /^admin\/governance\/roles$/,
    requestSchema: RoleSaveInSchema,
    responseSchema: ApprovalOutcomeSchema,
    requiresIdempotencyKey: true,
    relayErrorCodes: ADMIN_SECURITY_ERROR_CODES,
  },
  {
    method: "POST",
    pattern: new RegExp(`^admin/governance/users/${RECORD_ID}/roles$`),
    requestSchema: RoleAssignInSchema,
    responseSchema: ApprovalOutcomeSchema,
    requiresIdempotencyKey: true,
    relayErrorCodes: ADMIN_SECURITY_ERROR_CODES,
  },
  {
    method: "POST",
    pattern: new RegExp(`^admin/governance/users/${RECORD_ID}/permissions$`),
    requestSchema: DirectPermissionsInSchema,
    responseSchema: ApprovalOutcomeSchema,
    requiresIdempotencyKey: true,
    relayErrorCodes: ADMIN_SECURITY_ERROR_CODES,
  },
  {
    method: "POST",
    pattern: /^admin\/governance\/mass-restrictions$/,
    requestSchema: MassRestrictInSchema,
    responseSchema: ApprovalOutcomeSchema,
    requiresIdempotencyKey: true,
    relayErrorCodes: ADMIN_SECURITY_ERROR_CODES,
  },
  {
    method: "POST",
    pattern: /^admin\/governance\/security-settings$/,
    requestSchema: SecuritySettingsInSchema,
    responseSchema: ApprovalOutcomeSchema,
    requiresIdempotencyKey: true,
    relayErrorCodes: ADMIN_SECURITY_ERROR_CODES,
  },
  {
    method: "POST",
    pattern: new RegExp(`^admin/governance/approvals/${RECORD_ID}/approve$`),
    requestSchema: DecisionInSchema,
    responseSchema: ApprovalOutcomeSchema,
    requiresIdempotencyKey: true,
    relayErrorCodes: ADMIN_SECURITY_ERROR_CODES,
  },
  {
    method: "POST",
    pattern: new RegExp(`^admin/governance/approvals/${RECORD_ID}/reject$`),
    requestSchema: DecisionInSchema,
    responseSchema: ApprovalDecisionSchema,
    requiresIdempotencyKey: true,
    relayErrorCodes: ADMIN_SECURITY_ERROR_CODES,
  },
  {
    method: "POST",
    pattern: new RegExp(`^admin/governance/approvals/${RECORD_ID}/cancel$`),
    requestSchema: DecisionInSchema,
    responseSchema: ApprovalDecisionSchema,
    requiresIdempotencyKey: true,
    relayErrorCodes: ADMIN_SECURITY_ERROR_CODES,
  },
  {
    method: "POST",
    pattern: new RegExp(`^admin/governance/users/${RECORD_ID}/revoke-sessions$`),
    requestSchema: ReasonOnlyInSchema,
    responseSchema: AdminSessionsRevokedSchema,
    requiresIdempotencyKey: true,
    relayErrorCodes: ADMIN_SECURITY_ERROR_CODES,
  },

  // Marketplace and commerce administration (Phase 2).
  {
    method: "POST",
    pattern: new RegExp(`^admin/marketplace/stores/${RECORD_ID}/actions$`),
    requestSchema: StoreActionInSchema,
    responseSchema: StoreActionOutSchema,
    relayErrorCodes: ADMIN_SECURITY_ERROR_CODES,
  },
  {
    method: "POST",
    pattern: new RegExp(`^admin/marketplace/listings/${RECORD_ID}/actions$`),
    requestSchema: ListingActionInSchema,
    responseSchema: ListingActionOutSchema,
    relayErrorCodes: ADMIN_SECURITY_ERROR_CODES,
  },
  {
    method: "POST",
    pattern: /^admin\/marketplace\/featured$/,
    requestSchema: FeaturedCreateInSchema,
    responseSchema: FeaturedMutationOutSchema,
    relayErrorCodes: ADMIN_SECURITY_ERROR_CODES,
  },
  {
    method: "POST",
    pattern: new RegExp(`^admin/marketplace/featured/${RECORD_ID}/remove$`),
    requestSchema: FeaturedRemoveInSchema,
    responseSchema: FeaturedMutationOutSchema,
    relayErrorCodes: ADMIN_SECURITY_ERROR_CODES,
  },
  {
    method: "POST",
    pattern: new RegExp(`^admin/marketplace/orders/${RECORD_ID}/actions$`),
    requestSchema: OrderActionInSchema,
    responseSchema: OrderActionOutSchema,
    relayErrorCodes: ADMIN_SECURITY_ERROR_CODES,
  },
  // Phase 3: personal UI preferences, own display name, and notification
  // consent preferences. Natural value-idempotency (repeating the same value
  // writes no duplicate change or consent event).
  {
    method: "POST",
    pattern: /^admin\/governance\/preferences$/,
    requestSchema: UiPreferencesInSchema,
    responseSchema: UiPreferencesOutSchema,
    relayErrorCodes: ADMIN_SECURITY_ERROR_CODES,
  },
  {
    method: "POST",
    pattern: /^admin\/governance\/profile$/,
    requestSchema: AdminProfileInSchema,
    responseSchema: AdminProfileOutSchema,
    relayErrorCodes: ADMIN_SECURITY_ERROR_CODES,
  },
  {
    method: "POST",
    pattern: /^admin\/governance\/notification-preferences$/,
    requestSchema: NotificationPreferencesInSchema,
    responseSchema: NotificationPrefsOutSchema,
    relayErrorCodes: ADMIN_SECURITY_ERROR_CODES,
  },
  // Deterministic read-only assistant answer from verified backend analytics
  // (no model call, no state change, question never stored).
  {
    method: "POST",
    pattern: /^admin\/assistant\/ask$/,
    requestSchema: AssistantAnswerInSchema,
    responseSchema: AssistantAnswerOutSchema,
    relayErrorCodes: ADMIN_SECURITY_ERROR_CODES,
  },
  // Escrow provider directory (existing backend; two-person status approvals).
  {
    method: "POST",
    pattern: /^admin\/escrow-providers$/,
    requestSchema: EscrowCreateInSchema,
    responseSchema: EscrowProviderAdminSchema,
    requiresIdempotencyKey: true,
    relayErrorCodes: ADMIN_SECURITY_ERROR_CODES,
  },
  {
    method: "PATCH",
    pattern: new RegExp(`^admin/escrow-providers/${RECORD_ID}$`),
    requestSchema: EscrowEditInSchema,
    responseSchema: EscrowProviderAdminSchema,
    relayErrorCodes: ADMIN_SECURITY_ERROR_CODES,
  },
  {
    method: "POST",
    pattern: new RegExp(`^admin/escrow-providers/${RECORD_ID}/review$`),
    requestSchema: EscrowReviewInSchema,
    responseSchema: EscrowProviderAdminSchema,
    relayErrorCodes: ADMIN_SECURITY_ERROR_CODES,
  },
  {
    method: "POST",
    pattern: new RegExp(`^admin/escrow-providers/${RECORD_ID}/status$`),
    requestSchema: EscrowStatusInSchema,
    responseSchema: EscrowStatusOutSchema,
    relayErrorCodes: ADMIN_SECURITY_ERROR_CODES,
  },
];

// FastAPI's own 422 is {"detail": [{"msg": ...}, ...]}. Its first message is
// written for people ("Value error, The subject must be a single line"); the
// rejected input itself (each item's "input") is never passed on.
function validationMessage(detail: unknown): string | undefined {
  if (!Array.isArray(detail) || detail.length === 0) return undefined;
  const first = detail[0] as { msg?: unknown } | null;
  if (!first || typeof first.msg !== "string") return undefined;
  return first.msg.replace(/^Value error, /, "").slice(0, 300);
}

function findMutationOperation(method: string, pathWithoutLeadingSlash: string): MutationOperation | null {
  return MUTATION_OPERATIONS.find(
    (op) => op.method === method && op.pattern.test(pathWithoutLeadingSlash)
  ) ?? null;
}

// An administrator-session challenge (MFA not yet verified, enrollment
// required, fresh reauthentication needed) is a 403 carrying a stable
// X-Error-Code. Reads relay it so the dashboard can send the administrator to
// the right gate instead of showing a dead end as "not authorized".
async function adminSecurityFailure(upstream: Response, id: string) {
  const code = upstream.headers.get("x-error-code")?.trim();
  if (upstream.status !== 403 || !code || !ADMIN_SECURITY_ERROR_CODES.has(code)) return null;
  let detail: string | undefined;
  try {
    const body = (await upstream.clone().json()) as { detail?: unknown };
    if (typeof body.detail === "string" && body.detail.trim() !== "") detail = body.detail.trim().slice(0, 300);
  } catch {
    detail = undefined;
  }
  return NextResponse.json(
    {
      code,
      message: detail ?? ADMIN_SECURITY_ERROR_MESSAGES[code] ?? publicErrorMessage(upstream),
      request_id: id,
    },
    { status: 403, headers: { "X-Request-ID": id, "Cache-Control": "no-store" } },
  );
}

export async function GET(request: Request, context: { params: Promise<{ path: string[] }> }) {
  const id = requestId(request);
  const { path: segments } = await context.params;
  const requestedPath = `/${segments.join("/")}`;
  if (!isSafeAdminPath(requestedPath.slice(1))) {
    return NextResponse.json(
      { code: "path_not_allowlisted", message: "This admin endpoint is not allowlisted by the dashboard.", request_id: id },
      { status: 404, headers: { "X-Request-ID": id, "Cache-Control": "no-store" } }
    );
  }
  // SSE streams pass the upstream body through unbuffered as
  // text/event-stream. Never JSON-parse or buffer it here.
  if (isStreamPath(requestedPath.slice(1))) {
    const session = await readSessionTokens();
    const accessToken = session.accessToken;
    if (!accessToken) return missingAccessResponse(session, id);
    const sourceUrl = new URL(request.url);
    const upstreamPath = `${requestedPath}${sourceUrl.search}`;
    const forwardHeaders: Record<string, string> = { "X-Request-ID": id };
    const lastEventId = request.headers.get("last-event-id")?.trim();
    if (lastEventId && lastEventId.length <= 256) forwardHeaders["Last-Event-ID"] = lastEventId;
    try {
      const upstream = await upstreamStream(upstreamPath, { headers: forwardHeaders }, accessToken);
      if (!upstream.ok || !upstream.body) {
        return NextResponse.json(
          {
            code: upstream.status === 401 ? "unauthorized" : "upstream_error",
            message: publicErrorMessage(upstream),
            request_id: id,
          },
          { status: upstream.status, headers: { "X-Request-ID": id, "Cache-Control": "no-store" } }
        );
      }
      // NextResponse (not Response) so a refresh made for this request can
      // set its cookies on the stream response too.
      return applyRefreshedCookies(new NextResponse(upstream.body, {
        status: 200,
        headers: {
          "Content-Type": "text/event-stream",
          "Cache-Control": "no-store",
          Connection: "keep-alive",
          "X-Request-ID": id,
          "X-Accel-Buffering": "no",
        },
      }), session.refreshed);
    } catch (error) {
      const status = error instanceof BrokaApiError && error.status ? error.status : 503;
      const message = error instanceof BrokaApiError ? error.message : "The BROKA API could not be reached.";
      console.error(JSON.stringify({ event: "admin_proxy_stream_failure", request_id: id, path: requestedPath, status }));
      return NextResponse.json({ code: "backend_unavailable", message, request_id: id }, { status, headers: { "X-Request-ID": id, "Cache-Control": "no-store" } });
    }
  }
  const resource = resourceForPath(requestedPath);
  if (!resource) {
    return NextResponse.json(
      { code: "contract_not_registered", message: "This admin endpoint has no registered response contract.", request_id: id },
      { status: 502, headers: { "X-Request-ID": id, "Cache-Control": "no-store" } }
    );
  }

  // Jarvis Mode reads accept only the parameters their endpoint documents.
  // Other reads forward their query string unchanged, as before.
  const requestUrl = new URL(request.url);
  let upstreamSearch = requestUrl.search;
  if (isZenoResource(resource)) {
    const query = zenoReadQuery(resource, requestUrl.searchParams);
    if (!query.ok) return zenoInvalidQueryResponse(id);
    upstreamSearch = query.search;
  }

  const session = await readSessionTokens();
  let accessToken = session.accessToken;
  const refreshToken = session.refreshToken;
  if (!accessToken) return missingAccessResponse(session, id);

  const upstreamPath = `${requestedPath}${upstreamSearch}`;
  try {
    let upstream = await upstreamFetch(upstreamPath, { method: "GET", headers: { "X-Request-ID": id } }, accessToken);
    let refreshedTokens: RefreshedTokens | undefined = session.refreshed;
    if (upstream.status === 401 && refreshToken && !session.refreshed) {
      refreshedTokens = await refreshAccessToken(refreshToken);
      accessToken = refreshedTokens.accessToken;
      upstream = await upstreamFetch(upstreamPath, { method: "GET", headers: { "X-Request-ID": id } }, accessToken);
    }
    if (!upstream.ok) {
      if (isZenoResource(resource)) {
        const response = await zenoFailureResponse(upstream, id);
        return upstream.status === 401 ? clearSession(response) : response;
      }
      const securityFailure = await adminSecurityFailure(upstream, id);
      if (securityFailure) return securityFailure;
      const response = NextResponse.json(
        {
          code: upstream.status === 403 ? "forbidden" : upstream.status === 401 ? "unauthorized" : "upstream_error",
          message: publicErrorMessage(upstream),
          request_id: id,
        },
        { status: upstream.status, headers: { "X-Request-ID": id, "Cache-Control": "no-store" } }
      );
      return upstream.status === 401 ? clearSession(response) : response;
    }

    const validated = validateAdminResource(resource, await parseUnknownJson(upstream));
    const headers: Record<string, string> = { "X-Request-ID": id, "Cache-Control": "no-store" };
    // /admin/users reports its filtered total only through this header. The
    // browser needs it to distinguish "50 rows on this page" from the total
    // number of matching records; never synthesise it when it is absent.
    const total = totalCount(upstream);
    if (total !== null) headers["X-Total-Count"] = total;
    return applyRefreshedCookies(NextResponse.json(validated, { headers }), refreshedTokens);
  } catch (error) {
    const status = error instanceof BrokaApiError && error.status ? error.status : 503;
    const code = error instanceof BrokaApiError && error.code === "invalid-response" ? "contract_validation_failed" : status === 401 ? "unauthorized" : "backend_unavailable";
    const message = error instanceof BrokaApiError ? error.message : "The BROKA API could not be reached.";
    console.error(JSON.stringify({ event: "admin_proxy_failure", request_id: id, resource, status, code }));
    const response = NextResponse.json({ code, message, request_id: id }, { status, headers: { "X-Request-ID": id, "Cache-Control": "no-store" } });
    return status === 401 ? clearSession(response) : response;
  }
}

async function handleMutation(
  method: "POST" | "PATCH" | "DELETE",
  request: Request,
  context: { params: Promise<{ path: string[] }> }
) {
  const csrfFailure = requireSameOrigin(request);
  if (csrfFailure) return csrfFailure;

  const id = requestId(request);
  const { path: segments } = await context.params;
  const pathWithoutLeadingSlash = segments.join("/");
  const requestedPath = `/${pathWithoutLeadingSlash}`;

  // Find explicit allowed operation. A dot segment is never an id: fetch()
  // would resolve it out of the allowlisted prefix.
  const operation = hasDotSegment(pathWithoutLeadingSlash) ? null : findMutationOperation(method, pathWithoutLeadingSlash);
  if (!operation) {
    return NextResponse.json(
      { code: "mutation_not_allowlisted", message: `The ${method} operation for this path is not allowlisted.`, request_id: id },
      { status: 404, headers: { "X-Request-ID": id, "Cache-Control": "no-store" } }
    );
  }

  // Idempotency key extraction & validation
  const rawIdempotency = request.headers.get("x-idempotency-key")?.trim() || request.headers.get("idempotency-key")?.trim();
  let idempotencyKey: string | undefined;
  if (rawIdempotency) {
    if (rawIdempotency.length < 8 || rawIdempotency.length > 128) {
      return NextResponse.json(
        { code: "invalid_idempotency_key", message: "Idempotency key must be between 8 and 128 characters.", request_id: id },
        { status: 400, headers: { "X-Request-ID": id, "Cache-Control": "no-store" } }
      );
    }
    idempotencyKey = rawIdempotency;
  }
  if (operation.requiresIdempotencyKey && !idempotencyKey) {
    return NextResponse.json(
      { code: "idempotency_key_required", message: "This operation requires an X-Idempotency-Key header.", request_id: id },
      { status: 400, headers: { "X-Request-ID": id, "Cache-Control": "no-store" } }
    );
  }

  // Validate incoming request body if required
  let validatedBody: unknown = undefined;
  if (operation.requestSchema) {
    const bodyResult = await readBoundedJsonBody(request, MAX_PAYLOAD_BYTES);
    if (!bodyResult.ok) {
      return NextResponse.json(
        { code: bodyResult.code, message: bodyResult.message, request_id: id },
        { status: bodyResult.status, headers: { "X-Request-ID": id, "Cache-Control": "no-store" } }
      );
    }
    const parseResult = operation.requestSchema.safeParse(bodyResult.value);
    if (!parseResult.success) {
      return NextResponse.json(
        {
          code: "validation_failed",
          message: "Request payload did not match the expected schema.",
          errors: parseResult.error.flatten(),
          request_id: id,
        },
        { status: 422, headers: { "X-Request-ID": id, "Cache-Control": "no-store" } }
      );
    }
    validatedBody = parseResult.data;
  }

  // Authorization check
  const session = await readSessionTokens();
  let accessToken = session.accessToken;
  const refreshToken = session.refreshToken;
  if (!accessToken) return missingAccessResponse(session, id);

  const upstreamHeaders: Record<string, string> = {
    "X-Request-ID": id,
    Accept: "application/json",
  };
  if (idempotencyKey) upstreamHeaders["X-Idempotency-Key"] = idempotencyKey;
  if (validatedBody !== undefined) upstreamHeaders["Content-Type"] = "application/json";

  // Mutations carry their input in the validated body only. The browser's
  // query string used to be appended unchecked, a side channel past the
  // strict request schemas.
  const upstreamPath = requestedPath;

  try {
    let upstream = await upstreamFetch(
      upstreamPath,
      {
        method,
        headers: upstreamHeaders,
        body: validatedBody !== undefined ? JSON.stringify(validatedBody) : undefined,
      },
      accessToken
    );

    let refreshedTokens: RefreshedTokens | undefined = session.refreshed;
    if (upstream.status === 401 && refreshToken && !session.refreshed) {
      refreshedTokens = await refreshAccessToken(refreshToken);
      accessToken = refreshedTokens.accessToken;
      upstream = await upstreamFetch(
        upstreamPath,
        {
          method,
          headers: upstreamHeaders,
          body: validatedBody !== undefined ? JSON.stringify(validatedBody) : undefined,
        },
        accessToken
      );
    }

    if (!upstream.ok) {
      if (operation.errorPolicy === "zeno") {
        const response = await zenoFailureResponse(upstream, id);
        return upstream.status === 401 ? clearSession(response) : response;
      }
      // Only a client-error body is relayed to the browser, and only after it
      // is length-capped. A 5xx body can contain an upstream stack trace or
      // internal payload, so it is replaced with a generic message - unless
      // the operation lists the error codes its backend gives, and the body
      // carries one of them (see MutationOperation.relayErrorCodes).
      let upstreamErrDetail: string | undefined;
      let relayedCode: string | undefined;
      if (upstream.status < 500 || operation.relayErrorCodes) {
        try {
          const errJson = (await upstream.json()) as { detail?: unknown; message?: unknown; code?: unknown };
          // The code is in the body (Email Reply) or in X-Error-Code (the
          // notification routes, whose bodies are FastAPI's {"detail"}).
          const headerCode = upstream.headers.get("x-error-code")?.trim();
          const nestedDetail = errJson.detail && typeof errJson.detail === "object" ? (errJson.detail as { code?: unknown; message?: unknown }) : undefined;
          const bodyCode = typeof errJson.code === "string" ? errJson.code : (nestedDetail && typeof nestedDetail.code === "string" ? nestedDetail.code : undefined);
          const code = bodyCode ?? headerCode;
          const listed = Boolean(code && operation.relayErrorCodes?.has(code));
          const detail = validationMessage(errJson.detail) ?? (nestedDetail && typeof nestedDetail.message === "string" ? nestedDetail.message : undefined) ?? (typeof errJson.detail === "string" ? errJson.detail : errJson.message);
          if (typeof detail === "string" && detail.trim() !== "" && (upstream.status < 500 || listed)) {
            upstreamErrDetail = detail.trim().slice(0, 300);
            if (listed) relayedCode = code;
          }
        } catch {
          upstreamErrDetail = undefined;
        }
      }
      const code =
        relayedCode
          ? relayedCode
          : upstream.status === 409
          ? "conflict"
          : upstream.status === 422
          ? "validation_failed"
          : upstream.status === 403
          ? "forbidden"
          : upstream.status === 401
          ? "unauthorized"
          : upstream.status === 404
          ? "endpoint_unavailable"
          : "upstream_error";
      const message =
        upstream.status === 404
          ? "The BROKA API does not serve this endpoint. It may require a backend upgrade."
          : upstreamErrDetail || publicErrorMessage(upstream);

      const response = NextResponse.json(
        { code, message, request_id: id },
        { status: upstream.status, headers: { "X-Request-ID": id, "Cache-Control": "no-store" } }
      );
      return upstream.status === 401 ? clearSession(response) : response;
    }

    // An empty success has nothing to validate; parsing it threw, and the
    // catch below then failed again building a 204 with a JSON body.
    if (upstream.status === 204) {
      return applyRefreshedCookies(
        new NextResponse(null, { status: 204, headers: { "X-Request-ID": id, "Cache-Control": "no-store" } }),
        refreshedTokens,
      );
    }

    // Parse and runtime-validate response payload
    const rawResponse = await parseUnknownJson(upstream);
    const parsedResponse = operation.responseSchema.safeParse(rawResponse);
    if (!parsedResponse.success) {
      console.error(
        JSON.stringify({
          event: "admin_contract_validation_failed",
          path: requestedPath,
          method,
          request_id: id,
          issues: parsedResponse.error.issues.map((issue) => ({ path: issue.path, code: issue.code })),
        })
      );
      return NextResponse.json(
        {
          code: "contract_validation_failed",
          message: "The BROKA API returned data that does not match the verified response contract.",
          request_id: id,
        },
        { status: 502, headers: { "X-Request-ID": id, "Cache-Control": "no-store" } }
      );
    }

    return applyRefreshedCookies(NextResponse.json(parsedResponse.data, {
      status: upstream.status,
      headers: { "X-Request-ID": id, "Cache-Control": "no-store" },
    }), refreshedTokens);
  } catch (error) {
    const status = error instanceof BrokaApiError && error.status ? error.status : 503;
    const code =
      error instanceof BrokaApiError && error.code === "invalid-response"
        ? "contract_validation_failed"
        : status === 401
        ? "unauthorized"
        : "backend_unavailable";
    const message = error instanceof BrokaApiError ? error.message : "The BROKA API could not be reached.";
    console.error(JSON.stringify({ event: "admin_proxy_mutation_failure", request_id: id, path: requestedPath, method, status, code }));
    const response = NextResponse.json(
      { code, message, request_id: id },
      { status, headers: { "X-Request-ID": id, "Cache-Control": "no-store" } }
    );
    return status === 401 ? clearSession(response) : response;
  }
}

export async function POST(request: Request, context: { params: Promise<{ path: string[] }> }) {
  return handleMutation("POST", request, context);
}

export async function PATCH(request: Request, context: { params: Promise<{ path: string[] }> }) {
  return handleMutation("PATCH", request, context);
}

// Only the allowlisted DELETE operations (the Jarvis conversation path) reach
// handleMutation's table. Every other DELETE is answered 404 there.
export async function DELETE(request: Request, context: { params: Promise<{ path: string[] }> }) {
  return handleMutation("DELETE", request, context);
}
