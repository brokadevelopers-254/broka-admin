"use client";

import { useMemo, useRef, useState } from "react";
import { Landmark, Plus } from "lucide-react";
import { useQueryClient } from "@tanstack/react-query";

import { useAdminDetail, useAdminResource } from "@/hooks/use-admin-resource";
import { PageHeader } from "@/components/intelligence/visuals";
import { ResourceState } from "@/components/ui/primitives";
import { isApprovalPending, marketplaceRequest } from "@/lib/api/marketplace-client";
import type { EscrowProviderAdmin } from "@/lib/api/marketplace-schemas";
import { ActionDialog, type ActionField } from "./action-dialog";
import { useGovernedRunner } from "./governed";
import { KV, SectionCard, ToneTag, btnClass, when } from "./ui";

const STATUS_TABS = [
  { id: "all", label: "All providers" },
  { id: "draft", label: "Drafts" },
  { id: "under_review", label: "Review queue" },
  { id: "approved", label: "Approved" },
  { id: "suspended", label: "Suspended" },
  { id: "rejected", label: "Rejected" },
];

const TRANSITIONS: Record<string, string[]> = {
  draft: ["under_review", "rejected"],
  under_review: ["approved", "rejected", "suspended"],
  approved: ["under_review", "suspended"],
  suspended: ["under_review", "rejected"],
  rejected: ["under_review"],
};

const STATUS_LABEL: Record<string, string> = {
  under_review: "Move to review",
  approved: "Approve (two-person approval)",
  suspended: "Suspend listing (two-person approval)",
  rejected: "Reject listing (two-person approval)",
};

const PAYMENT_LABELS: Record<string, string> = {
  mpesa_stk_push: "M-Pesa STK Push", mpesa: "M-Pesa", mpesa_paybill: "M-Pesa Paybill",
  mpesa_till: "M-Pesa Till", bank_transfer: "Bank transfer", card: "Card",
};
const CATEGORY_LABELS: Record<string, string> = {
  goods: "Goods", services: "Services", vehicles: "Vehicles",
  property: "Property and rent", digital: "Digital goods", freelance: "Freelance work",
};
const DISCLOSURE_LABELS: Record<string, string> = {
  published_fixed: "Published fixed fee (verified source)",
  published_percentage: "Published percentage fee (verified source)",
  published_tiered: "Published tiered fee",
  quote_required: "Quote required — no fee published",
  not_disclosed: "Fee not disclosed publicly",
  under_review: "Fee information under review",
};

function str(value: unknown): string | null {
  return typeof value === "string" && value.trim() ? value : null;
}

function ruleSummary(rule: unknown): string {
  if (!rule || typeof rule !== "object") return "Not published";
  const r = rule as Record<string, unknown>;
  if (typeof r.label === "string" && r.label) {
    const parts = [r.label];
    if (r.percent !== undefined && r.percent !== null) parts.push(`${r.percent}%`);
    if (r.fixed !== undefined && r.fixed !== null) parts.push(`KES ${r.fixed}`);
    return parts.join(" — ");
  }
  if (r.percent !== undefined && r.percent !== null) return `${r.percent}%${r.fixed ? ` + KES ${r.fixed}` : ""}`;
  if (r.fixed !== undefined && r.fixed !== null) return `KES ${r.fixed}`;
  return JSON.stringify(rule).slice(0, 120);
}

/** A blank draft record matching backend schema.blank_record (nothing claimed). */
function blankRecord(id: string, displayName: string, domain: string, extras: { legal_entity_name?: string; tagline?: string }) {
  const cleanDomain = domain.trim().toLowerCase();
  return {
    id,
    display_name: displayName.trim(),
    status: "draft",
    tagline: extras.tagline?.trim() || null,
    identity: {
      legal_entity_name: extras.legal_entity_name?.trim() || null,
      legal_entity_confirmed: false,
      operator_note: null,
      website_url: `https://${cleanDomain}/`,
      canonical_domain: cleanDomain,
      contact_email: null, contact_phone: null, terms_url: null, privacy_url: null,
      countries: ["KE"], confusable_with: [], logo_url: null,
    },
    pricing: {
      disclosure: "under_review", currency: "KES", basis: "not_stated",
      commission: null, processing_fees: [], payout_fees: [],
      absorbs_mpesa_fees: null, additional_fees_may_apply: null,
      source_url: null, quote_url: null, last_verified: null, public_note: null,
    },
    conditions: {
      min_amount: null, max_amount: null, amount_basis: "not_stated",
      payment_methods: null, payout_methods: null, registration_required: null,
      kyc_required: null, categories: null, regions: null, other: [],
    },
    protection: {
      how_funds_are_held: null, when_funds_locked: null, release_conditions: null,
      auto_release: { can_occur: null, description: null }, confirmation_window: null,
      buyer_protection: null, seller_protection: null, dispute_initiation: null,
      evidence_required: null, dispute_timeframe: null, refund_conditions: null,
      cancellation_policy: null, deposit_insurance: null, notable_terms: [],
    },
    transaction_setup: {
      counterparty_fields: { full_name: "unknown", phone: "unknown", email: "unknown" },
      account_registration: { buyer: null, seller: null },
      notes: [],
    },
    trust: {
      identity_verification: "not_started", terms_review: "not_started",
      pricing_review: "not_started", operational_test: "not_started",
      last_verified: null, next_review: null, sources: [],
      internal_notes: null, reviewed_by: null,
    },
    public_notice: null,
  };
}

export function EscrowProvidersWorkspace({ initialSelectedId = "" }: { initialSelectedId?: string }) {
  const queryClient = useQueryClient();
  const [tab, setTab] = useState("all");
  const [selectedId, setSelectedId] = useState<string | null>(initialSelectedId || null);
  const [dialog, setDialog] = useState<null | "create" | "edit" | "pricing" | "review" | `status:${string}`>(null);
  const createKeyRef = useRef<string>(crypto.randomUUID());

  const { run, notify, reauthElement, noticeElement } = useGovernedRunner();
  const list = useAdminResource("escrowProviders");
  const detail = useAdminDetail("escrowProviderDetail", selectedId ?? "", Boolean(selectedId));
  const statusQuery = useAdminResource("adminAuthStatus");
  const permissions = statusQuery.data?.permissions ?? [];
  const canManage = permissions.includes("can_manage_escrow_providers");
  const canApprove = permissions.includes("can_approve_escrow_providers");

  const filtered = useMemo(() => {
    const items = list.data?.items ?? [];
    return tab === "all" ? items : items.filter((i) => i.status === tab);
  }, [list.data, tab]);

  function openCreate() {
    createKeyRef.current = crypto.randomUUID();
    setDialog("create");
  }

  async function runStatus(provider: EscrowProviderAdmin, targetStatus: string, values: Record<string, string>) {
    const result = await run(
      () => marketplaceRequest(`admin/escrow-providers/${encodeURIComponent(provider.record.id)}/status`, {
        status: targetStatus,
        reason: values.reason.trim(),
        public_notice: values.public_notice?.trim() || null,
        expected_version: provider.version,
      }, { idempotencyKey: crypto.randomUUID() }),
      `${STATUS_LABEL[targetStatus]} — ${provider.record.display_name}`,
    );
    if (isApprovalPending(result)) {
      notify(`Submitted for approval by a second administrator. The directory status has NOT changed yet (request ${result.approval.id}). Track it under Settings → Approvals.`, "info");
    } else {
      notify(`Provider status updated to ${targetStatus.replaceAll("_", " ")}.`, "success");
    }
    void list.refetch();
    void detail.refetch();
    void queryClient.invalidateQueries({ queryKey: ["broka-admin", "governanceApprovals"] });
  }

  return (
    <div className="space-y-5">
      <PageHeader
        eyebrow="Finance & Providers · Escrow directory"
        title="Escrow providers"
        description="Independent escrow companies listed as information for buyers and sellers. BROKA is an information and facilitation platform, never an escrow custodian — nothing on this page holds, transfers, releases or refunds funds."
        icon={<Landmark size={18} />}
        actions={canManage ? <button type="button" onClick={openCreate} className={btnClass(true)}><span className="inline-flex items-center gap-1.5"><Plus size={13} /> Create provider draft</span></button> : undefined}
      />

      {noticeElement}
      {reauthElement}

      <SectionCard title="Provider directory" subtitle="Domain allowlist comes from deployment configuration; only listed (approved / under review) providers appear to buyers.">
        <div className="flex flex-wrap gap-2">
          {STATUS_TABS.map((t) => {
            const count = t.id === "all" ? (list.data?.items.length ?? 0) : (list.data?.items.filter((i) => i.status === t.id).length ?? 0);
            return (
              <button
                key={t.id}
                type="button"
                onClick={() => setTab(t.id)}
                className={`rounded-lg border px-3 py-1.5 text-xs transition ${tab === t.id ? "border-[#8b75ff] bg-[#8b75ff]/20 text-white" : "border-white/[0.08] bg-black/20 text-slate-300 hover:text-white"}`}
              >
                {t.label} <span className="ml-1 rounded bg-white/10 px-1.5 text-[10px]">{count}</span>
              </button>
            );
          })}
        </div>
        {list.data?.allowed_domains.length ? (
          <p className="mt-3 text-[11px] text-slate-500">Approved canonical domains: {list.data.allowed_domains.join(", ")}</p>
        ) : null}
      </SectionCard>

      {list.isLoading ? (
        <div className="nx-panel p-5"><ResourceState state="loading" message="Loading provider directory…" /></div>
      ) : list.isError ? (
        <div className="nx-panel p-5"><ResourceState state="error" message={list.error instanceof Error ? list.error.message : "Unable to load providers."} action={<button type="button" onClick={() => void list.refetch()} className={btnClass()}>Retry</button>} /></div>
      ) : filtered.length === 0 ? (
        <div className="nx-panel p-5"><ResourceState state="empty" message="No providers in this view." /></div>
      ) : (
        <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
          {filtered.map((item) => (
            <button
              key={item.id}
              type="button"
              onClick={() => setSelectedId(item.id)}
              className={`rounded-xl border p-4 text-left transition ${selectedId === item.id ? "border-[#8b75ff] bg-[#8b75ff]/10" : "border-white/[0.08] bg-black/20 hover:border-white/20"}`}
            >
              <div className="flex items-start justify-between gap-2">
                <p className="text-sm font-semibold text-slate-100">{item.name}</p>
                <ToneTag value={item.status} label={item.status.replaceAll("_", " ")} />
              </div>
              <div className="mt-3 flex flex-wrap gap-2 text-[11px] text-slate-400">
                <ToneTag value={item.freshness === "current" ? "active" : "under_review"} label={`Freshness: ${item.freshness}`} />
                {item.needs_review ? <span className="text-amber-300">Needs re-verification</span> : null}
                {item.can_be_approved ? <span className="text-emerald-300">Approval checks met</span> : <span>Checks incomplete</span>}
              </div>
            </button>
          ))}
        </div>
      )}

      {selectedId ? (
        <SectionCard title="Provider record" subtitle="Verified, unverified, estimated and outdated facts are labelled from the backend record — never inferred.">
          {detail.isLoading ? (
            <ResourceState state="loading" message="Loading provider…" />
          ) : detail.isError || !detail.data ? (
            <ResourceState state="error" message={detail.error instanceof Error ? detail.error.message : "Unable to load this provider."} />
          ) : (
            <ProviderDetailBody
              data={detail.data}
              canManage={canManage}
              canApprove={canApprove}
              onAction={setDialog}
            />
          )}
        </SectionCard>
      ) : null}

      {dialog && list.data ? (
        <EscrowDialogs
          dialog={dialog}
          data={detail.data ?? null}
          allowedDomains={list.data.allowed_domains}
          createKeyRef={createKeyRef}
          run={run}
          notify={notify}
          onClose={() => setDialog(null)}
          onDone={() => { void list.refetch(); void detail.refetch(); }}
          onStatus={runStatus}
        />
      ) : null}
    </div>
  );
}

function ProviderDetailBody({
  data,
  canManage,
  canApprove,
  onAction,
}: {
  data: EscrowProviderAdmin;
  canManage: boolean;
  canApprove: boolean;
  onAction: (d: "edit" | "pricing" | "review" | `status:${string}`) => void;
}) {
  const r = data.record;
  const identity = r.identity;
  const pricing = r.pricing;
  const conditions = r.conditions;
  const trust = r.trust;
  const setup = (r.transaction_setup ?? {}) as Record<string, unknown>;
  const counterparty = (setup.counterparty_fields as Record<string, unknown> | undefined) ?? {};
  const accountReg = (setup.account_registration as Record<string, unknown> | undefined) ?? {};
  const nextStatuses = TRANSITIONS[r.status] ?? [];

  const sources = ((trust as Record<string, unknown>).sources as Array<{ label?: string; url?: string }> | undefined) ?? [];

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <div className="flex flex-wrap items-center gap-2">
            <h3 className="text-base font-bold text-slate-100">{r.display_name}</h3>
            <ToneTag value={r.status} label={`Directory: ${r.status.replaceAll("_", " ")}`} />
            <ToneTag value={data.freshness.state === "current" ? "active" : "under_review"} label={`Freshness: ${data.freshness.state}`} />
            {data.listed_publicly ? <span className="text-xs text-slate-400">Visible publicly</span> : <span className="text-xs text-slate-500">Not listed publicly</span>}
          </div>
          <p className="mt-1 text-xs text-slate-500">Version {data.version} · Canonical domain {identity.canonical_domain} · Last verification {trust.last_verified ?? "never"} · Next review {trust.next_review ?? "not set"}</p>
          {data.freshness.warnings?.length ? (
            <ul className="mt-2 space-y-1 text-xs text-amber-200">{data.freshness.warnings.map((w, i) => <li key={i}>• {w}</li>)}</ul>
          ) : null}
        </div>

        <div className="flex flex-wrap gap-2">
          {canManage ? (
            <>
              <button type="button" onClick={() => onAction("edit")} className={btnClass()}>Edit details / sources</button>
              <button type="button" onClick={() => onAction("pricing")} className={btnClass()}>Update fee information</button>
              <button type="button" onClick={() => onAction("review")} className={btnClass()}>Record review date</button>
            </>
          ) : null}
          {nextStatuses.map((target) => {
            const needsApprove = target !== "under_review";
            if (needsApprove && !canApprove) return null;
            if (!needsApprove && !canManage) return null;
            return (
              <button key={target} type="button" onClick={() => onAction(`status:${target}`)} className={target === "suspended" || target === "rejected" ? "rounded-lg border border-rose-400/30 bg-rose-400/[0.08] px-3 py-2 text-xs text-rose-200 hover:bg-rose-400/15" : btnClass(target === "approved")}>
                {STATUS_LABEL[target]}
              </button>
            );
          })}
        </div>
      </div>

      {r.status === "suspended" ? (
        <p className="rounded-lg border border-amber-400/25 bg-amber-400/[0.08] p-3 text-xs text-amber-100">
          Suspended providers are not reinstated straight to approved: by policy they return to review (submit for review above) and then go through two-person approval.
        </p>
      ) : null}

      {data.approval_blockers.length ? (
        <div className="rounded-lg border border-white/[0.08] bg-black/20 p-3 text-xs">
          <p className="font-semibold text-slate-200">What blocks approval (cannot be waived):</p>
          <ul className="mt-1.5 list-disc space-y-1 pl-5 text-slate-300">{data.approval_blockers.map((b) => <li key={b}>{b}</li>)}</ul>
        </div>
      ) : null}

      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <KV label="Fee disclosure">{DISCLOSURE_LABELS[pricing.disclosure] ?? pricing.disclosure}</KV>
        <KV label="Commission">{pricing.disclosure === "under_review" || pricing.disclosure === "not_disclosed" || pricing.disclosure === "quote_required" ? "No verified fee figure shown" : ruleSummary(pricing.commission)}</KV>
        <KV label="Pricing verified on">{pricing.last_verified ?? "Not verified"}</KV>
        <KV label="Fee source reference">{pricing.source_url ? <a href={pricing.source_url} target="_blank" rel="noreferrer" className="text-[#a895ff] hover:text-white">{pricing.source_url}</a> : "None recorded"}</KV>
        <KV label="Payment methods">{(conditions.payment_methods ?? []).map((m) => PAYMENT_LABELS[m] ?? m).join(", ") || "Not documented"}</KV>
        <KV label="Payout methods">{(conditions.payout_methods ?? []).map((m) => PAYMENT_LABELS[m] ?? m).join(", ") || "Not documented"}</KV>
        <KV label="Supported transaction categories">{(conditions.categories ?? []).map((c) => CATEGORY_LABELS[c] ?? c).join(", ") || "Not documented"}</KV>
        <KV label="Amount range">KES {conditions.min_amount ?? "?"} – {conditions.max_amount ?? "?"}</KV>
        <KV label="Legal entity">{identity.legal_entity_name ?? "Not stated"} {identity.legal_entity_confirmed ? "(confirmed)" : "(unconfirmed)"}</KV>
        <KV label="Official website"><a href={identity.website_url ?? `https://${identity.canonical_domain}/`} target="_blank" rel="noreferrer" className="text-[#a895ff] hover:text-white">{identity.canonical_domain}</a></KV>
        <KV label="Terms / Privacy">{identity.terms_url ? <a href={identity.terms_url} target="_blank" rel="noreferrer" className="text-[#a895ff]">Terms</a> : "No terms URL"} · {identity.privacy_url ? <a href={identity.privacy_url} target="_blank" rel="noreferrer" className="text-[#a895ff]">Privacy</a> : "No privacy URL"}</KV>
        <KV label="Requirements">Registration: {conditions.registration_required === null || conditions.registration_required === undefined ? "not documented" : conditions.registration_required ? "required" : "not required"} · KYC: {conditions.kyc_required === null || conditions.kyc_required === undefined ? "not documented" : conditions.kyc_required ? "required" : "not required"}</KV>
      </div>

      <SectionCard title="Release, refund & dispute rules (provider's own terms)">
        <div className="grid gap-3 sm:grid-cols-2">
          <KV label="Release conditions">{str(r.protection.release_conditions) ?? "Not documented"}</KV>
          <KV label="Refund conditions">{str(r.protection.refund_conditions) ?? "Not documented"}</KV>
          <KV label="How to open a dispute">{str(r.protection.dispute_initiation) ?? "Not documented"}</KV>
          <KV label="Confirmation window">{str(r.protection.confirmation_window) ?? "Not documented"}</KV>
        </div>
      </SectionCard>

      <SectionCard title="Provider transaction requirements (pre-launch preparation)">
        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
          <KV label="Counterparty full name">{String(counterparty.full_name ?? "unknown")}</KV>
          <KV label="Counterparty phone">{String(counterparty.phone ?? "unknown")}</KV>
          <KV label="Counterparty email">{String(counterparty.email ?? "unknown")}</KV>
          <KV label="Account registration">Buyer: {String(accountReg.buyer ?? "unknown")} · Seller: {String(accountReg.seller ?? "unknown")}</KV>
        </div>
      </SectionCard>

      <div className="grid gap-4 sm:grid-cols-2">
        <SectionCard title="Review states by area" subtitle="Each area's check result is recorded separately.">
          <ul className="space-y-2 text-xs text-slate-300">
            <li>Identity verification: <strong>{trust.identity_verification}</strong></li>
            <li>Terms review: <strong>{trust.terms_review}</strong></li>
            <li>Pricing review: <strong>{trust.pricing_review}</strong></li>
            <li>Operational test: <strong>{trust.operational_test}</strong></li>
          </ul>
        </SectionCard>
        <SectionCard title="Source references" subtitle={`${sources.length} recorded source reference(s)`}>
          {sources.length === 0 ? <p className="text-xs text-slate-500">No source references recorded yet.</p> : (
            <ul className="space-y-1 text-xs">
              {sources.map((s, i) => <li key={i}><a href={s.url} target="_blank" rel="noreferrer" className="text-[#a895ff] hover:text-white">{s.label ?? s.url}</a></li>)}
            </ul>
          )}
        </SectionCard>
      </div>

      <SectionCard title="Provider change history" subtitle="Append-only revisions with who made them and why.">
        {!data.revisions || data.revisions.length === 0 ? (
          <p className="text-xs text-slate-500">No stored revisions (seed provider, not yet edited).</p>
        ) : (
          <ul className="space-y-2 text-xs">
            {data.revisions.map((rev) => (
              <li key={rev.id} className="rounded-lg border border-white/[0.06] bg-black/20 p-3">
                <div className="flex justify-between gap-2"><span className="font-semibold text-slate-200">v{rev.version} · {rev.kind.replaceAll("_", " ")}</span><span className="text-slate-500">{when(rev.created_at)}</span></div>
                <p className="mt-1 text-slate-300">{rev.reason}</p>
                {rev.source_url ? <p className="mt-1 text-[11px] text-slate-400">Source: {rev.source_url} {rev.source_note ? `— ${rev.source_note}` : ""}</p> : null}
                <p className="mt-1 text-[11px] text-slate-500">By {rev.actor_id}</p>
              </li>
            ))}
          </ul>
        )}
      </SectionCard>
    </div>
  );
}

function EscrowDialogs({
  dialog,
  data,
  allowedDomains,
  createKeyRef,
  run,
  notify,
  onClose,
  onDone,
  onStatus,
}: {
  dialog: string;
  data: EscrowProviderAdmin | null;
  allowedDomains: string[];
  createKeyRef: { current: string };
  run: <T>(action: () => Promise<T>, label: string) => Promise<T>;
  notify: (message: string, tone?: "success" | "danger" | "info") => void;
  onClose: () => void;
  onDone: () => void;
  onStatus: (provider: EscrowProviderAdmin, target: string, values: Record<string, string>) => Promise<void>;
}) {
  const today = new Date().toISOString().slice(0, 10);
  const nextMonth = new Date(Date.now() + 90 * 86400_000).toISOString().slice(0, 10);

  if (dialog === "create") {
    const domainOptions = allowedDomains.map((d) => ({ value: d, label: d }));
    const fields: ActionField[] = [
      { name: "id", label: "Provider id (lower-case letters, digits, underscores)", type: "text", required: true, placeholder: "e.g. escrow_africa_ke" },
      { name: "display_name", label: "Display name", type: "text", required: true },
      { name: "canonical_domain", label: "Canonical domain (from deployment allowlist)", type: domainOptions.length ? "select" : "text", options: domainOptions, required: true, defaultValue: domainOptions[0]?.value ?? "" },
      { name: "legal_entity_name", label: "Legal entity name (optional)", type: "text" },
      { name: "tagline", label: "Tagline (optional)", type: "text" },
      { name: "reason", label: "Reason for adding this draft (min 5 chars)", type: "textarea", required: true },
    ];
    return (
      <ActionDialog
        title="Create escrow provider draft"
        subtitle="Always created as a draft. Idempotency-protected and audited. Adding a domain is controlled by deployment configuration."
        fields={fields}
        submitLabel="Create draft"
        onClose={onClose}
        onSubmit={async (values) => {
          const id = values.id.trim();
          if (!/^[a-z][a-z0-9_]{1,39}$/.test(id)) throw new Error("Provider id must start with a lower-case letter and use only a-z, 0-9 and underscores (2-40 chars).");
          if (allowedDomains.length && !allowedDomains.includes(values.canonical_domain)) throw new Error("Domain must be on the deployment's approved provider domains list.");
          const record = blankRecord(id, values.display_name, values.canonical_domain, { legal_entity_name: values.legal_entity_name, tagline: values.tagline });
          await run(
            () => marketplaceRequest("admin/escrow-providers", { record, reason: values.reason.trim() }, { idempotencyKey: createKeyRef.current }),
            "Create escrow provider draft",
          );
          notify(`Draft ${id} created.`, "success");
          onDone();
        }}
      />
    );
  }

  if (!data) return null;
  const r = data.record;
  const domain = r.identity.canonical_domain;

  if (dialog === "edit") {
    const sources = ((r.trust as Record<string, unknown>).sources as Array<{ label?: string; url?: string }> | undefined) ?? [];
    const sourceLines = sources.map((s) => `${s.label ?? ""} | ${s.url ?? ""}`).join("\n");
    return (
      <ActionDialog
        title={`Edit provider details — ${r.display_name}`}
        subtitle="Changing details or conditions clears checks they would invalidate (the backend reports what was cleared)."
        fields={[
          { name: "display_name", label: "Display name", type: "text", required: true, defaultValue: r.display_name },
          { name: "tagline", label: "Tagline", type: "text", defaultValue: r.tagline ?? "" },
          { name: "legal_entity_name", label: "Legal entity name", type: "text", defaultValue: r.identity.legal_entity_name ?? "" },
          { name: "terms_url", label: `Terms URL (https, on ${domain})`, type: "text", defaultValue: r.identity.terms_url ?? "" },
          { name: "privacy_url", label: `Privacy policy URL (https, on ${domain})`, type: "text", defaultValue: r.identity.privacy_url ?? "" },
          { name: "payment_methods", label: "Payment methods (comma-separated codes: mpesa_stk_push, mpesa, mpesa_paybill, mpesa_till, bank_transfer, card)", type: "text", defaultValue: (r.conditions.payment_methods ?? []).join(", ") },
          { name: "categories", label: "Categories (comma-separated: goods, services, vehicles, property, digital, freelance)", type: "text", defaultValue: (r.conditions.categories ?? []).join(", ") },
          { name: "sources", label: `Source references (one per line: Label | https://${domain}/page)`, type: "textarea", defaultValue: sourceLines },
          { name: "reason", label: "Edit reason (min 5 chars)", type: "textarea", required: true },
        ]}
        submitLabel="Save edit"
        onClose={onClose}
        onSubmit={async (values) => {
          const sourcesPatch = values.sources.split("\n").map((line) => line.trim()).filter(Boolean).map((line) => {
            const [label, ...urlParts] = line.split("|").map((p) => p.trim());
            return { label, url: urlParts.join("|") };
          });
          const patch: Record<string, unknown> = {
            display_name: values.display_name.trim(),
            tagline: values.tagline.trim() || null,
            identity: {
              legal_entity_name: values.legal_entity_name.trim() || null,
              terms_url: values.terms_url.trim() || null,
              privacy_url: values.privacy_url.trim() || null,
            },
            conditions: {
              payment_methods: values.payment_methods.split(",").map((s) => s.trim()).filter(Boolean) || null,
              categories: values.categories.split(",").map((s) => s.trim()).filter(Boolean),
            },
            trust: { sources: sourcesPatch },
          };
          if ((patch.conditions as Record<string, unknown>).payment_methods && !((patch.conditions as { payment_methods: string[] }).payment_methods.length)) {
            (patch.conditions as Record<string, unknown>).payment_methods = null;
          }
          if (!(patch.conditions as { categories: string[] }).categories.length) {
            (patch.conditions as Record<string, unknown>).categories = null;
          }
          const res = await run(
            () => marketplaceRequest(`admin/escrow-providers/${encodeURIComponent(r.id)}`, { patch, reason: values.reason.trim(), expected_version: data.version }, { method: "PATCH", idempotencyKey: crypto.randomUUID() }),
            `Edit provider — ${r.display_name}`,
          ) as EscrowProviderAdmin;
          notify(res.cleared?.length ? `Saved. Cleared checks: ${res.cleared.join(", ")}` : "Provider details saved.", "success");
          onDone();
        }}
      />
    );
  }

  if (dialog === "pricing") {
    const commission = (r.pricing.commission && typeof r.pricing.commission === "object" ? r.pricing.commission : {}) as Record<string, unknown>;
    return (
      <ActionDialog
        title={`Update fee information — ${r.display_name}`}
        subtitle="Fee changes require the provider's own fee page as evidence and clear any previous pricing review until it is re-verified. Unpublished quotes never carry numbers."
        fields={[
          {
            name: "disclosure", label: "Fee disclosure", type: "select", required: true, defaultValue: r.pricing.disclosure,
            options: [
              { value: "published_percentage", label: "Published percentage fee" },
              { value: "published_fixed", label: "Published fixed fee" },
              ...((r.pricing.commission as Record<string, unknown> | null)?.tiers ? [{ value: "published_tiered", label: "Published tiered fee (keep existing tiers)" }] : []),
              { value: "quote_required", label: "Quote required (no fee figure)" },
              { value: "not_disclosed", label: "Not disclosed (no fee figure)" },
              { value: "under_review", label: "Under review (no fee figure)" },
            ],
          },
          { name: "commission_percent", label: "Commission percent (for percentage disclosure)", type: "text", defaultValue: commission.percent !== undefined && commission.percent !== null ? String(commission.percent) : "" },
          { name: "commission_fixed", label: "Fixed fee in KES (for fixed disclosure)", type: "text", defaultValue: commission.fixed !== undefined && commission.fixed !== null ? String(commission.fixed) : "" },
          { name: "source_url", label: `Fee source URL (https, on ${domain})`, type: "text", required: true, placeholder: `https://${domain}/fees` },
          { name: "source_note", label: "What that page states (min 10 chars)", type: "textarea", required: true },
          { name: "reason", label: "Update reason (min 5 chars)", type: "textarea", required: true },
        ]}
        submitLabel="Save fee information"
        onClose={onClose}
        onSubmit={async (values) => {
          let commissionPatch: Record<string, unknown> | null = null;
          if (values.disclosure === "published_percentage") {
            const pct = Number(values.commission_percent);
            if (!Number.isFinite(pct) || pct < 0 || pct > 100) throw new Error("Enter a commission percentage between 0 and 100.");
            commissionPatch = { label: "Escrow commission", percent: pct };
          } else if (values.disclosure === "published_fixed") {
            const fixed = Number(values.commission_fixed);
            if (!Number.isFinite(fixed) || fixed < 0) throw new Error("Enter a fixed commission in KES (0 or more).");
            commissionPatch = { label: "Escrow commission", fixed };
          }
          const nonCalculable = ["quote_required", "not_disclosed", "under_review"].includes(values.disclosure);
          const patch = {
            pricing: {
              disclosure: values.disclosure,
              source_url: values.source_url.trim(),
              // Never wipe published processing/payout fees or tier bands on a commission edit;
              // figures are only cleared when disclosure forbids them.
              processing_fees: nonCalculable ? [] : (r.pricing.processing_fees ?? []),
              payout_fees: nonCalculable ? [] : (r.pricing.payout_fees ?? []),
              commission: nonCalculable
                ? null
                : values.disclosure === "published_tiered"
                  ? (r.pricing.commission ?? null)
                  : commissionPatch,
            },
          };
          const res = await run(
            () => marketplaceRequest(`admin/escrow-providers/${encodeURIComponent(r.id)}`, {
              patch,
              reason: values.reason.trim(),
              expected_version: data.version,
              source_url: values.source_url.trim(),
              source_note: values.source_note.trim(),
            }, { method: "PATCH", idempotencyKey: crypto.randomUUID() }),
            `Update provider fees — ${r.display_name}`,
          ) as EscrowProviderAdmin;
          notify(res.cleared?.length ? `Fee information saved. Cleared checks: ${res.cleared.join(", ")}` : "Fee information saved. Record a pricing review before approval.", "success");
          onDone();
        }}
      />
    );
  }

  if (dialog === "review") {
    return (
      <ActionDialog
        title={`Record review — ${r.display_name}`}
        subtitle="Records that an area was checked and when. Verified checks need a verification date (not in the future); pricing checks also need source evidence."
        fields={[
          {
            name: "area", label: "Review area", type: "select", required: true,
            options: [
              { value: "identity", label: "Identity verification" },
              { value: "terms", label: "Terms review" },
              { value: "pricing", label: "Pricing review" },
              { value: "operational", label: "Operational test" },
            ],
          },
          {
            name: "outcome", label: "Outcome", type: "select", required: true,
            options: [
              { value: "verified", label: "verified (identity / terms / pricing)" },
              { value: "passed", label: "passed (operational test only)" },
              { value: "failed", label: "failed" },
              { value: "pending", label: "pending (checked, awaiting evidence)" },
            ],
          },
          { name: "verified_on", label: "Verification date (YYYY-MM-DD, not in future)", type: "date", required: true, defaultValue: today },
          { name: "next_review", label: "Next review date (YYYY-MM-DD, after verification date)", type: "date", defaultValue: nextMonth },
          { name: "source_url", label: `Source URL (https, on ${domain}; required for pricing verification)`, type: "text", defaultValue: r.pricing.source_url ?? "" },
          { name: "source_note", label: "What the source showed (min 10 chars for pricing)", type: "textarea" },
          { name: "reason", label: "Review note / reason (min 5 chars)", type: "textarea", required: true },
        ]}
        submitLabel="Record review"
        onClose={onClose}
        onSubmit={async (values) => {
          await run(
            () => marketplaceRequest(`admin/escrow-providers/${encodeURIComponent(r.id)}/review`, {
              area: values.area,
              outcome: values.outcome,
              reason: values.reason.trim(),
              verified_on: values.verified_on || null,
              next_review: values.next_review || null,
              source_url: values.source_url.trim() || null,
              source_note: values.source_note?.trim() || null,
              expected_version: data.version,
            }, { idempotencyKey: crypto.randomUUID() }),
            `Record provider review — ${r.display_name}`,
          );
          notify("Review recorded.", "success");
          onDone();
        }}
      />
    );
  }

  if (dialog.startsWith("status:")) {
    const target = dialog.slice("status:".length);
    return (
      <ActionDialog
        title={`${STATUS_LABEL[target] ?? target} — ${r.display_name}`}
        subtitle={
          target === "under_review"
            ? "Submitting for review applies immediately (no status removal) and is audited."
            : "This directory status change requires your recent step-up reauthentication and approval by a second administrator. A 202 means accepted for review, not applied."
        }
        fields={[
          { name: "reason", label: "Reason (min 5 chars)", type: "textarea", required: true },
          { name: "public_notice", label: "Optional public notice (neutral statement of listing status)", type: "textarea" },
        ]}
        submitLabel={target === "under_review" ? "Submit for review" : "Submit for approval"}
        onClose={onClose}
        onSubmit={(values) => onStatus(data, target, values)}
      />
    );
  }

  return null;
}
