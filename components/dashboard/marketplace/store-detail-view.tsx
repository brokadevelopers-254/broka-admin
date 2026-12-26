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
import { KV, SectionCard, ToneTag, btnClass, fmtKesMinor, when } from "./ui";

type StoreActionName = "suspend" | "reinstate" | "pause_orders" | "resume_orders" | "investigate" | "note";

const ACTION_LABELS: Record<StoreActionName, string> = {
  suspend: "Suspend shop",
  reinstate: "Reinstate shop",
  pause_orders: "Pause new orders",
  resume_orders: "Resume new orders",
  investigate: "Log investigation",
  note: "Record moderation note",
};

export function StoreDetailView({ storeId }: { storeId: string }) {
  const detail = useAdminDetail("marketplaceStoreDetail", storeId);
  const statusQuery = useAdminResource("adminAuthStatus");
  const { run, notify, reauthElement, noticeElement } = useGovernedRunner();
  const [dialog, setDialog] = useState<StoreActionName | null>(null);

  const canManage = (statusQuery.data?.permissions ?? []).includes("can_manage_admin_stores");

  if (detail.isLoading) return <div className="nx-panel p-5"><ResourceState state="loading" message="Loading shop record…" /></div>;
  if (detail.isError || !detail.data) {
    const notFound = (detail.error as { status?: number } | undefined)?.status === 404;
    return (
      <div className="nx-panel p-5">
        <ResourceState
          state={notFound ? "empty" : "error"}
          message={detail.error instanceof Error ? detail.error.message : "Shop not found."}
          action={<Link href="/stores" className={btnClass()}>Back to shops</Link>}
        />
      </div>
    );
  }

  const { store, performance, recent_listings, complaints, moderation_history } = detail.data;

  function fieldsFor(action: StoreActionName): ActionField[] {
    const fields: ActionField[] = [
      { name: "reason", label: action === "note" ? "Moderation note summary" : "Reason", type: "textarea", required: true, placeholder: "Record why this action is being taken (kept in history and audit log)." },
    ];
    if (action === "suspend") {
      fields.push({
        name: "suspended_until", label: "Suspension end (optional)", type: "datetime-local",
        hint: "Leave blank for an open-ended suspension. The owner's own account and account status are never changed.",
      });
    }
    fields.push({ name: "notes", label: "Additional internal notes (optional)", type: "textarea" });
    return fields;
  }

  async function submitAction(action: StoreActionName, values: Record<string, string>) {
    const body: Record<string, unknown> = {
      action,
      reason: values.reason.trim(),
      expected_version: store.moderation_version,
    };
    if (values.notes?.trim()) body.notes = values.notes.trim();
    if (action === "suspend" && values.suspended_until) body.suspended_until = new Date(values.suspended_until).toISOString();
    await run(
      () => marketplaceRequest(`admin/marketplace/stores/${encodeURIComponent(store.id)}/actions`, body, { idempotencyKey: crypto.randomUUID() }),
      `${ACTION_LABELS[action]} — ${store.name}`,
    );
    notify(
      action === "suspend" ? "Shop suspended. The owner's account was not affected."
        : action === "reinstate" ? "Shop reinstated."
          : action === "pause_orders" ? "New orders paused at shop level."
            : action === "resume_orders" ? "Administrative order pause lifted." : "Shop moderation entry recorded.",
      "success",
    );
    void detail.refetch();
  }

  const buttons: StoreActionName[] = [
    ...(store.suspended
      ? (["reinstate"] as const)
      : (["suspend", store.admin_orders_paused ? "resume_orders" : "pause_orders"] as const)),
    "investigate", "note",
  ];

  return (
    <div className="space-y-5">
      <div className="flex items-center justify-between">
        <Link href="/stores" className="inline-flex items-center gap-1.5 text-xs text-slate-400 hover:text-white"><ArrowLeft size={14} /> All shops</Link>
        <div className="flex flex-wrap items-center gap-4 text-xs">
          <Link href={`/orders?store_id=${store.id}`} className="text-[#a895ff] hover:text-white">Shop orders</Link>
          <Link href={`/listings?store_id=${store.id}`} className="text-[#a895ff] hover:text-white">Shop listings</Link>
          <Link href={`/complaints?about=${store.owner.id}`} className="text-[#a895ff] hover:text-white">Complaints about owner</Link>
          <Link href={`/investigate?q=${encodeURIComponent(store.name)}`} className="text-[#a895ff] hover:text-white">Open in unified investigation</Link>
        </div>
      </div>

      <PageHeader
        eyebrow="Marketplace & Commerce · Shop record"
        title={store.name}
        description={`@${store.slug} · ${store.category ?? "General"} · Store-level moderation (separate from the owner's account).`}
        actions={
          canManage ? (
            <div className="flex flex-wrap gap-2">
              {buttons.map((action) => (
                <button
                  key={action}
                  type="button"
                  onClick={() => setDialog(action)}
                  className={action === "suspend" ? "rounded-lg bg-rose-500/85 px-3 py-2 text-xs font-semibold text-white hover:bg-rose-500" : btnClass(action === "reinstate")}
                >
                  {ACTION_LABELS[action]}
                </button>
              ))}
            </div>
          ) : <StatusBadge tone="info">Read-only access</StatusBadge>
        }
      />

      {noticeElement}
      {reauthElement}

      {store.suspended || store.admin_orders_paused ? (
        <div className="rounded-xl border border-amber-400/25 bg-amber-400/[0.08] p-4 text-xs leading-5 text-amber-100">
          {store.suspended ? <p><strong>Shop suspended:</strong> {store.admin_status_reason} {store.admin_suspended_until ? `(until ${when(store.admin_suspended_until)})` : "(open-ended)"}.</p> : null}
          {store.admin_orders_paused ? <p><strong>Admin order pause:</strong> {store.admin_orders_pause_reason}.</p> : null}
          <p className="mt-1 text-amber-200/80">These are shop-level restrictions. Owner account status is <strong>{store.owner.account_status ?? "active"}</strong>.</p>
        </div>
      ) : null}

      <div className="grid gap-4 lg:grid-cols-3">
        <KV label="Owner account"><Link href={`/users/${store.owner.id}`} className="text-[#a895ff] hover:text-white">{store.owner.name ?? store.owner.id}</Link><p className="text-[11px] text-slate-500">{store.owner.email ?? ""} · {store.owner.account_status ?? "active"}</p></KV>
        <KV label="Shop's own open/closed toggle">{store.is_active ? "Open (owner setting)" : "Closed by owner"} · Owner accepting orders: {store.accepting_orders ? "yes" : "no"}</KV>
        <KV label="Moderation version">{store.moderation_version} · {store.county ?? ""} {store.subcounty ?? ""} · {store.store_type ?? ""}</KV>
        <KV label="Listings">{store.counts.active_listings} active / {store.counts.listings} total</KV>
        <KV label="Orders">{store.counts.open_orders} open · {store.counts.completed_orders} completed · {store.counts.orders} total</KV>
        <KV label="Rating">{store.rating !== null && store.rating !== undefined ? `${store.rating.toFixed(1)} / 10 (${store.rating_reviews} reviews)` : "No rating yet"}</KV>
      </div>

      <div className="grid gap-5 lg:grid-cols-2">
        <SectionCard title="Store performance" subtitle={performance.note}>
          <div className="grid grid-cols-2 gap-3">
            <KV label="Open orders">{performance.open_orders}</KV>
            <KV label="Completed orders">{performance.completed_orders}</KV>
            <KV label="Declined orders">{performance.declined_orders ?? 0}</KV>
            <KV label="Cancelled orders">{performance.cancelled_orders ?? 0}</KV>
            <KV label="Completed order value (not escrow)">{fmtKesMinor(performance.completed_total_minor ?? 0)}</KV>
            <KV label="Last order / listing">{when(store.last_order_at)}<br />{when(store.last_listing_at)}</KV>
          </div>
        </SectionCard>

        <SectionCard title="Suspicion and inactivity signals" subtitle="Signals help triage; they never act on the shop automatically.">
          <div className="flex flex-wrap gap-2">
            {store.signals.length ? store.signals.map((s) => <ToneTag key={s} value={s} label={s.replaceAll("_", " ")} />) : <span className="text-xs text-slate-400">No active moderation signals.</span>}
          </div>
          <p className="mt-3 text-xs leading-5 text-slate-400">Problem-reported orders: {store.counts.problem_orders ?? 0} · Complaints about this shop: {store.counts.complaints}</p>
          <p className="mt-1 text-xs text-slate-400">Registered: {when(store.created_at)} · Public URL slug: @{store.slug}</p>
        </SectionCard>
      </div>

      <SectionCard title="Product and listing activity" subtitle="Latest listings in this shop; open one to moderate it.">
        {recent_listings.length === 0 ? <p className="text-xs text-slate-500">This shop has no listings yet.</p> : (
          <ul className="divide-y divide-white/[0.06] text-xs">
            {recent_listings.map((l) => (
              <li key={l.id} className="flex flex-wrap items-center justify-between gap-2 py-2.5">
                <div>
                  <Link href={`/listings/${l.id}`} className="font-medium text-slate-100 hover:text-[#c9beff]">{l.name}</Link>
                  <p className="text-[11px] text-slate-500">{l.category} · {l.status}</p>
                </div>
                <div className="flex items-center gap-2">
                  {l.moderation_state !== "visible" ? <ToneTag value={l.moderation_state} /> : null}
                  <span className="text-slate-300">KES {(l.price ?? 0).toLocaleString("en-KE")}</span>
                </div>
              </li>
            ))}
          </ul>
        )}
      </SectionCard>

      <SectionCard title={`Store complaints (${complaints.length})`} subtitle="Complaints referencing this shop, from the existing triage queue.">
        {complaints.length === 0 ? <p className="text-xs text-slate-500">No complaints reference this shop.</p> : (
          <ul className="space-y-3 text-xs">
            {complaints.map((c) => (
              <li key={c.id} className="rounded-lg border border-white/[0.06] bg-black/20 p-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <p className="font-semibold text-slate-200">{c.subject}</p>
                  <ToneTag value={c.status} />
                </div>
                {c.body ? <p className="mt-1 line-clamp-3 text-slate-400">{c.body}</p> : null}
                <p className="mt-2 text-[11px] text-slate-500">
                  {when(c.created_at)} ·{" "}
                  {c.related_user_id ? <Link href={`/users/${c.related_user_id}`} className="text-[#a895ff]">Related account</Link> : null}
                  {c.related_listing_id ? <Link href={`/listings/${c.related_listing_id}`} className="ml-3 text-[#a895ff]">Related listing</Link> : null}
                  {" · "}<Link href={`/complaints?id=${c.id}`} className="text-[#a895ff]">Complaints workspace</Link>
                </p>
              </li>
            ))}
          </ul>
        )}
      </SectionCard>

      <SectionCard title="Store moderation history" subtitle="Append-only record of administrative interventions on this shop.">
        {moderation_history.length === 0 ? <p className="text-xs text-slate-500">No administrative interventions recorded for this shop yet.</p> : (
          <ol className="space-y-3 text-xs">
            {moderation_history.map((e) => (
              <li key={e.id} className="rounded-lg border border-white/[0.06] bg-black/20 p-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="font-semibold text-slate-200">{e.action.replaceAll("_", " ")}</span>
                  <span className="text-slate-500">{when(e.created_at)}</span>
                </div>
                <p className="mt-1 text-slate-300">{e.reason}</p>
                {e.notes ? <p className="mt-1 text-slate-400">{e.notes}</p> : null}
                <p className="mt-1 text-[11px] text-slate-500">By {e.actor_name ?? e.actor_id}</p>
              </li>
            ))}
          </ol>
        )}
      </SectionCard>

      {dialog ? (
        <ActionDialog
          title={`${ACTION_LABELS[dialog]} — ${store.name}`}
          subtitle="Requires a written reason. Suspend/reinstate require fresh step-up reauthentication. The owner's account is never touched."
          fields={fieldsFor(dialog)}
          submitLabel={ACTION_LABELS[dialog]}
          onClose={() => setDialog(null)}
          onSubmit={(values) => submitAction(dialog, values)}
        />
      ) : null}
    </div>
  );
}
