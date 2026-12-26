"use client";

import { useState } from "react";
import Link from "next/link";
import { ArrowLeft } from "lucide-react";

import { useAdminDetail, useAdminResource } from "@/hooks/use-admin-resource";
import { PageHeader } from "@/components/intelligence/visuals";
import { ResourceState, StatusBadge } from "@/components/ui/primitives";
import { marketplaceRequest } from "@/lib/api/marketplace-client";
import { ActionDialog, type ActionField } from "./action-dialog";
import { useGovernedRunner } from "./governed";
import { KV, SectionCard, ToneTag, btnClass, fmtKes, when } from "./ui";

type ListingActionName = "hide" | "restrict" | "restore" | "note" | "review_report";

const LABELS: Record<ListingActionName, string> = {
  hide: "Hide from buyers",
  restrict: "Temporary restriction",
  restore: "Restore visibility",
  note: "Record moderation note",
  review_report: "Log report review",
};

export function ListingDetailView({ listingId }: { listingId: string }) {
  const detail = useAdminDetail("marketplaceListingDetail", listingId);
  const statusQuery = useAdminResource("adminAuthStatus");
  const { run, notify, reauthElement, noticeElement } = useGovernedRunner();
  const [dialog, setDialog] = useState<ListingActionName | null>(null);

  const permissions = statusQuery.data?.permissions ?? [];
  const canModerate = permissions.includes("can_moderate_admin_listings");

  if (detail.isLoading) return <div className="nx-panel p-5"><ResourceState state="loading" message="Loading listing record…" /></div>;
  if (detail.isError || !detail.data) {
    const notFound = (detail.error as { status?: number } | undefined)?.status === 404;
    return <div className="nx-panel p-5"><ResourceState state={notFound ? "empty" : "error"} message={detail.error instanceof Error ? detail.error.message : "Listing not found."} action={<Link href="/listings" className={btnClass()}>Back to listings</Link>} /></div>;
  }

  const { listing, seller, store, complaints, moderation_history, modification_history, featured_placements, repeat_offender_signals } = detail.data;

  function fieldsFor(action: ListingActionName): ActionField[] {
    const fields: ActionField[] = [
      { name: "reason", label: "Reason", type: "textarea", required: true },
    ];
    if (action === "restrict") {
      fields.push({ name: "restricted_until", label: "Restriction ends at *", type: "datetime-local", required: true, hint: "Buyers stop seeing the listing until this time. Lifecycle status stays unchanged." });
    }
    fields.push({ name: "notes", label: "Internal notes (optional)", type: "textarea" });
    return fields;
  }

  async function submitAction(action: ListingActionName, values: Record<string, string>) {
    const body: Record<string, unknown> = {
      action,
      reason: values.reason.trim(),
      expected_version: listing.moderation_version,
    };
    if (values.notes?.trim()) body.notes = values.notes.trim();
    if (action === "restrict" && values.restricted_until) body.restricted_until = new Date(values.restricted_until).toISOString();
    await run(
      () => marketplaceRequest(`admin/marketplace/listings/${encodeURIComponent(listing.id)}/actions`, body, { idempotencyKey: crypto.randomUUID() }),
      `${LABELS[action]} — ${listing.name}`,
    );
    notify(
      action === "restore" ? "Listing visibility restored."
        : action === "hide" ? "Listing hidden from buyer feeds."
          : action === "restrict" ? "Temporary listing restriction applied." : "Listing moderation entry recorded.",
      "success",
    );
    void detail.refetch();
  }

  return (
    <div className="space-y-5">
      <div className="flex items-center justify-between">
        <Link href="/listings" className="inline-flex items-center gap-1.5 text-xs text-slate-400 hover:text-white"><ArrowLeft size={14} /> All listings</Link>
        <div className="flex flex-wrap items-center gap-4 text-xs">
          <Link href={`/listings?seller_id=${seller.id}`} className="text-[#a895ff] hover:text-white">More from this seller</Link>
          <Link href={`/orders?seller_id=${seller.id}`} className="text-[#a895ff] hover:text-white">Seller orders</Link>
          <Link href={`/complaints?about=${seller.id}`} className="text-[#a895ff] hover:text-white">Complaints about seller</Link>
          <Link href={`/investigate?q=${encodeURIComponent(listing.name)}`} className="text-[#a895ff] hover:text-white">Open in unified investigation</Link>
        </div>
      </div>

      <PageHeader
        eyebrow="Marketplace & Commerce · Listing record"
        title={listing.name}
        description={`${listing.category ?? "General"} · Lifecycle status ${listing.status} (never changed by moderation) · ${fmtKes(listing.price)}`}
        actions={
          canModerate ? (
            <div className="flex flex-wrap gap-2">
              {listing.moderation_state !== "visible" ? (
                <button type="button" onClick={() => setDialog("restore")} className={btnClass(true)}>{LABELS.restore}</button>
              ) : (
                <>
                  <button type="button" onClick={() => setDialog("hide")} className="rounded-lg bg-rose-500/85 px-3 py-2 text-xs font-semibold text-white hover:bg-rose-500">{LABELS.hide}</button>
                  <button type="button" onClick={() => setDialog("restrict")} className={btnClass()}>{LABELS.restrict}</button>
                </>
              )}
              <button type="button" onClick={() => setDialog("review_report")} className={btnClass()}>{LABELS.review_report}</button>
              <button type="button" onClick={() => setDialog("note")} className={btnClass()}>{LABELS.note}</button>
            </div>
          ) : <StatusBadge tone="info">Read-only access</StatusBadge>
        }
      />

      {noticeElement}
      {reauthElement}

      {listing.moderation_state !== "visible" ? (
        <div className="rounded-xl border border-amber-400/25 bg-amber-400/[0.08] p-4 text-xs leading-5 text-amber-100">
          <strong>Moderation state: {listing.moderation_state}.</strong> {listing.moderation_reason}
          {listing.restricted_until ? ` · Ends ${when(listing.restricted_until)}` : ""}
          <p className="mt-1 text-amber-200/80">Seller lifecycle status is still <strong>{listing.status}</strong>. Suspensions of the seller's account are separate and never automatic.</p>
        </div>
      ) : null}

      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <KV label="Seller"><Link href={`/users/${seller.id}`} className="text-[#a895ff] hover:text-white">{seller.name ?? seller.id}</Link><p className="text-[11px] text-slate-500">{seller.account_status ?? "active"}</p></KV>
        <KV label="Shop">{store ? <Link href={`/stores/${store.id}`} className="text-[#a895ff] hover:text-white">{store.name ?? store.id}</Link> : "Personal listing (no shop)"}</KV>
        <KV label="Moderation version / expiry">{listing.moderation_version} · Featured until {when(listing.featured_until)}</KV>
        <KV label="Organic views">{listing.views ?? 0} (never edited by admins)</KV>
      </div>

      {listing.description ? (
        <SectionCard title="Listing description"><p className="text-xs leading-6 text-slate-300">{listing.description}</p></SectionCard>
      ) : null}

      <SectionCard title="Repeat-offender & report signals">
        <div className="flex flex-wrap items-center gap-3 text-xs">
          <span className="text-slate-300">Seller moderation interventions (90d): <strong>{repeat_offender_signals.seller_moderated_listings_90d}</strong></span>
          <span className="text-slate-300">Seller complaints: <strong>{repeat_offender_signals.seller_complaints_total}</strong></span>
          {repeat_offender_signals.flagged_repeat_offender ? <ToneTag value="under_review" label="Repeat-offender signal" /> : null}
        </div>
      </SectionCard>

      <div className="grid gap-5 lg:grid-cols-2">
        <SectionCard title={`Listing reports (${complaints.length})`}>
          {complaints.length === 0 ? <p className="text-xs text-slate-500">No complaints reference this listing.</p> : (
            <ul className="space-y-3 text-xs">
              {complaints.map((c) => (
                <li key={c.id} className="rounded-lg border border-white/[0.06] bg-black/20 p-3">
                  <div className="flex justify-between gap-2"><p className="font-semibold text-slate-200">{c.subject}</p><ToneTag value={c.status} /></div>
                  {c.body ? <p className="mt-1 text-slate-400">{c.body}</p> : null}
                  <p className="mt-1 text-[11px] text-slate-500">{when(c.created_at)} · <Link href={`/complaints?id=${c.id}`} className="text-[#a895ff]">Open in complaints</Link></p>
                </li>
              ))}
            </ul>
          )}
        </SectionCard>

        <SectionCard title="Featured placement history" subtitle="Editorial promotion history for this listing.">
          {featured_placements.length === 0 ? <p className="text-xs text-slate-500">Never featured editorially.</p> : (
            <ul className="space-y-2 text-xs">
              {featured_placements.map((p) => (
                <li key={p.id} className="rounded-lg border border-white/[0.06] bg-black/20 p-3">
                  <div className="flex justify-between gap-2"><span className="text-slate-200">{when(p.starts_at)} → {when(p.expires_at)}</span><ToneTag value={p.effective_status ?? p.status} /></div>
                  <p className="mt-1 text-slate-400">{p.reason}</p>
                </li>
              ))}
            </ul>
          )}
        </SectionCard>
      </div>

      <SectionCard title="Moderation history" subtitle="Every administrative visibility action on this listing.">
        {moderation_history.length === 0 ? <p className="text-xs text-slate-500">No moderation actions recorded yet.</p> : (
          <ol className="space-y-3 text-xs">
            {moderation_history.map((e) => (
              <li key={e.id} className="rounded-lg border border-white/[0.06] bg-black/20 p-3">
                <div className="flex justify-between gap-2"><span className="font-semibold text-slate-200">{e.action.replaceAll("_", " ")}</span><span className="text-slate-500">{when(e.created_at)}</span></div>
                <p className="mt-1 text-slate-300">{e.reason}</p>
                {e.notes ? <p className="mt-1 text-slate-400">{e.notes}</p> : null}
                <p className="mt-1 text-[11px] text-slate-500">By {e.actor_name ?? e.actor_id}</p>
              </li>
            ))}
          </ol>
        )}
      </SectionCard>

      <SectionCard title="Ownership & modification history" subtitle="Audit records for this listing (edits, payments, status changes, moderation).">
        {modification_history.length === 0 ? <p className="text-xs text-slate-500">No recorded modifications beyond creation.</p> : (
          <ul className="space-y-2 text-xs">
            {modification_history.map((a) => (
              <li key={a.id} className="rounded-lg border border-white/[0.06] bg-black/20 p-3">
                <div className="flex justify-between gap-2"><span className="font-semibold text-slate-200">{a.action.replaceAll("_", " ")}</span><span className="text-slate-500">{when(a.created_at)}</span></div>
                {a.detail ? <p className="mt-1 text-slate-400">{a.detail}</p> : null}
                <p className="mt-1 text-[11px] text-slate-500">Actor: {a.actor_id}</p>
              </li>
            ))}
          </ul>
        )}
      </SectionCard>

      {dialog ? (
        <ActionDialog
          title={`${LABELS[dialog]} — ${listing.name}`}
          subtitle="A written reason is required. Hide/restrict/restore require fresh step-up reauthentication. Organic popularity metrics are never altered."
          fields={fieldsFor(dialog)}
          submitLabel={LABELS[dialog]}
          onClose={() => setDialog(null)}
          onSubmit={(values) => submitAction(dialog, values)}
        />
      ) : null}
    </div>
  );
}
