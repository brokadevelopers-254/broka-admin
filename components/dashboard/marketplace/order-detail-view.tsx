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

type OrderActionName = "investigate" | "note" | "flag" | "unflag" | "escalate" | "restrict" | "restore" | "resolve";

const LABELS: Record<OrderActionName, string> = {
  investigate: "Open investigation",
  note: "Add internal note",
  flag: "Flag for review",
  unflag: "Clear review flag",
  escalate: "Escalate complaint",
  restrict: "Operational restriction",
  restore: "Restore restricted order",
  resolve: "Record resolution",
};

export function OrderDetailView({ orderId }: { orderId: string }) {
  const detail = useAdminDetail("marketplaceOrderDetail", orderId);
  const statusQuery = useAdminResource("adminAuthStatus");
  const { run, notify, reauthElement, noticeElement } = useGovernedRunner();
  const [dialog, setDialog] = useState<OrderActionName | null>(null);

  const permissions = statusQuery.data?.permissions ?? [];
  const canInvestigate = permissions.includes("can_investigate_store_orders_admin");

  if (detail.isLoading) return <div className="nx-panel p-5"><ResourceState state="loading" message="Loading order record…" /></div>;
  if (detail.isError || !detail.data) {
    const notFound = (detail.error as { status?: number } | undefined)?.status === 404;
    return <div className="nx-panel p-5"><ResourceState state={notFound ? "empty" : "error"} message={detail.error instanceof Error ? detail.error.message : "Order not found."} action={<Link href="/orders" className={btnClass()}>Back to orders</Link>} /></div>;
  }

  const order = detail.data;
  const inv = order.investigation;

  function fieldsFor(action: OrderActionName): ActionField[] {
    const fields: ActionField[] = [
      { name: "reason", label: action === "note" ? "Internal investigation note" : "Justification / reason", type: "textarea", required: true },
    ];
    if (action === "restrict") {
      fields.unshift({
        name: "restriction_kind", label: "Restriction type", type: "select", required: true,
        options: [
          { value: "payment_review", label: "Payment review hold (admin only)" },
          { value: "delivery_review", label: "Delivery review" },
          { value: "fraud_review", label: "Fraud review" },
          { value: "other", label: "Other operational review" },
        ],
      });
    }
    if (action !== "note") {
      fields.push({ name: "notes", label: "Internal notes (optional)", type: "textarea" });
    }
    return fields;
  }

  async function submitAction(action: OrderActionName, values: Record<string, string>) {
    const body: Record<string, unknown> = {
      action,
      reason: values.reason.trim(),
      expected_version: inv?.version ?? 0,
    };
    if (values.notes?.trim()) body.notes = values.notes.trim();
    if (action === "restrict") body.restriction_kind = values.restriction_kind;
    await run(
      () => marketplaceRequest(`admin/marketplace/orders/${encodeURIComponent(order.id)}/actions`, body, { idempotencyKey: crypto.randomUUID() }),
      `${LABELS[action]} — order ${order.reference}`,
    );
    notify(`"${LABELS[action]}" recorded. Order lifecycle, stock and payment state are unchanged.`, "success");
    void detail.refetch();
  }

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <Link href="/orders" className="inline-flex items-center gap-1.5 text-xs text-slate-400 hover:text-white"><ArrowLeft size={14} /> Orders control centre</Link>
        <Link href={`/investigate?q=${encodeURIComponent(order.reference)}`} className="text-xs text-[#a895ff] hover:text-white">Related records in investigation</Link>
      </div>

      <PageHeader
        eyebrow="Marketplace & Commerce · Order lifecycle"
        title={`Order ${order.reference}`}
        description={order.policy}
        actions={
          canInvestigate ? (
            <div className="flex max-w-xl flex-wrap justify-end gap-2">
              {inv?.state !== "investigating" ? <button type="button" onClick={() => setDialog("investigate")} className={btnClass()}>{LABELS.investigate}</button> : null}
              {inv?.flagged ? <button type="button" onClick={() => setDialog("unflag")} className={btnClass()}>{LABELS.unflag}</button> : <button type="button" onClick={() => setDialog("flag")} className={btnClass()}>{LABELS.flag}</button>}
              <button type="button" onClick={() => setDialog("note")} className={btnClass()}>{LABELS.note}</button>
              {inv?.escalated ? null : <button type="button" onClick={() => setDialog("escalate")} className={btnClass()}>{LABELS.escalate}</button>}
              {inv?.restriction_kind ? null : <button type="button" onClick={() => setDialog("restrict")} className="rounded-lg bg-amber-500/85 px-3 py-2 text-xs font-semibold text-black hover:bg-amber-500">{LABELS.restrict}</button>}
              {inv && (inv.restriction_kind || inv.escalated) ? <button type="button" onClick={() => setDialog("restore")} className={btnClass(true)}>{LABELS.restore}</button> : null}
              {inv?.state !== "resolved" ? <button type="button" onClick={() => setDialog("resolve")} className={btnClass(true)}>{LABELS.resolve}</button> : null}
            </div>
          ) : <StatusBadge tone="info">Read-only access</StatusBadge>
        }
      />

      {noticeElement}
      {reauthElement}

      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <KV label="Order reference / status"><span className="font-mono">{order.reference}</span><div className="mt-1"><ToneTag value={order.status} label={order.status.replaceAll("_", " ")} /></div></KV>
        <KV label="Buyer"><Link href={`/users/${order.buyer.id}`} className="text-[#a895ff] hover:text-white">{order.buyer.name ?? order.buyer.id}</Link><p className="text-[11px] text-slate-500">{order.buyer.email ?? ""} · {order.buyer.account_status ?? ""}</p></KV>
        <KV label="Seller"><Link href={`/users/${order.seller.id}`} className="text-[#a895ff] hover:text-white">{order.seller.name ?? order.seller.id}</Link><p className="text-[11px] text-slate-500">{order.seller.email ?? ""} · {order.seller.account_status ?? ""}</p></KV>
        <KV label="Store"><Link href={`/stores/${order.store.id}`} className="text-[#a895ff] hover:text-white">{order.store.name ?? order.store.id}</Link><p className="text-[11px] text-slate-500">Shop moderation: {order.store.admin_status ?? "active"}</p></KV>
      </div>

      {inv ? (
        <SectionCard title="Active administrative investigation" subtitle="Metadata only — this panel never changes the order's lifecycle status.">
          <div className="flex flex-wrap items-center gap-2 text-xs">
            <ToneTag value={inv.state} label={`State: ${inv.state}`} />
            {inv.flagged ? <ToneTag value="under_review" label="Flagged for review" /> : null}
            {inv.escalated ? <ToneTag value="suspended" label="Escalated" /> : null}
            {inv.restriction_kind ? <ToneTag value="restricted" label={`Hold: ${inv.restriction_kind.replaceAll("_", " ")}`} /> : null}
            <span className="text-slate-400">Version {inv.version} · Updated {when(inv.updated_at)}</span>
          </div>
          {inv.flag_reason ? <p className="mt-2 text-xs text-slate-300">Flag reason: {inv.flag_reason}</p> : null}
          {inv.restriction_reason ? <p className="mt-1 text-xs text-slate-300">Restriction reason: {inv.restriction_reason}</p> : null}
          {inv.resolution ? <p className="mt-2 rounded-lg border border-emerald-400/20 bg-emerald-400/[0.06] p-3 text-xs text-emerald-100">Resolution: {inv.resolution}{inv.resolution_note ? ` — ${inv.resolution_note}` : ""}</p> : null}
          {order.investigation_notes.length ? (
            <ul className="mt-4 space-y-2 text-xs">
              {order.investigation_notes.map((n) => (
                <li key={n.id} className="rounded-lg border border-white/[0.06] bg-black/20 p-3">
                  <div className="flex justify-between gap-2"><span className="font-semibold text-slate-200">{n.kind.replaceAll("_", " ")}</span><span className="text-slate-500">{when(n.created_at)}</span></div>
                  <p className="mt-1 text-slate-300">{n.reason}</p>
                  {n.note ? <p className="mt-1 text-slate-400">{n.note}</p> : null}
                </li>
              ))}
            </ul>
          ) : null}
        </SectionCard>
      ) : null}

      <div className="grid gap-5 lg:grid-cols-2">
        <SectionCard title="Products, quantities & agreed prices" subtitle={`Currency: ${order.totals.currency} · ${order.totals.agreed ? "Buyer confirmed agreed terms" : "Terms not yet finally confirmed by buyer"}`}>
          <ul className="space-y-3 text-xs">
            {order.items.map((item) => (
              <li key={item.id} className="rounded-lg border border-white/[0.06] bg-black/20 p-3">
                <div className="flex justify-between gap-2">
                  <Link href={`/listings/${item.listing_id}`} className="font-semibold text-slate-100 hover:text-[#c9beff]">{item.name}</Link>
                  <span className="text-slate-400">{item.stock_state}</span>
                </div>
                <div className="mt-2 grid grid-cols-3 gap-2 text-[11px] text-slate-300">
                  <div>Asked: {item.requested_quantity} × {fmtKesMinor(item.requested_unit_price_minor)}</div>
                  <div>Offered: {item.proposed_quantity ?? "—"} × {item.proposed_unit_price_minor ? fmtKesMinor(item.proposed_unit_price_minor) : "—"}</div>
                  <div>Agreed: {item.final_quantity ?? "—"} × {item.final_unit_price_minor ? fmtKesMinor(item.final_unit_price_minor) : "—"}</div>
                </div>
              </li>
            ))}
          </ul>
          <div className="mt-3 text-xs text-slate-300">
            Requested subtotal: {fmtKesMinor(order.totals.requested_subtotal_minor)} · Agreed subtotal: {fmtKesMinor(order.totals.seller_subtotal_minor)} · Delivery: {fmtKesMinor(order.totals.delivery_fee_minor)} · <strong>Total: {fmtKesMinor(order.totals.total_minor ?? order.totals.requested_subtotal_minor)}</strong>
          </div>
        </SectionCard>

        <SectionCard title="Payment arrangement, reports & deadlines" subtitle={order.payment.notice}>
          <div className="grid gap-3 sm:grid-cols-2">
            <KV label="Arrangement">{(order.payment.arrangement ?? "Not chosen yet").replaceAll("_", " ")}</KV>
            <KV label="External escrow provider">{order.payment.provider ? `${order.payment.provider.name ?? ""} (${order.payment.provider.domain ?? order.payment.provider.id ?? "no domain"})` : "None"}</KV>
            <KV label="Payment initiation deadline">{when(order.payment_deadline.deadline_at)}</KV>
            <KV label="Resolution window ends">{when(order.payment_deadline.resolution_until)}</KV>
            <KV label="Extensions approved">{order.payment_deadline.extension_count ?? 0} · Last requested {when(order.payment_deadline.extension_requested_at)}</KV>
            <KV label="Buyer reported starting escrow">{when(order.payment_deadline.escrow_initiated_reported_at)}</KV>
          </div>
          <h4 className="mt-4 text-[11px] font-semibold uppercase tracking-[0.12em] text-slate-400">Payment deadline & extension history</h4>
          {(order.payment_deadline.history ?? []).length === 0 ? (
            <p className="mt-1 text-xs text-slate-500">No payment deadline or extension events recorded on this order.</p>
          ) : (
            <ul className="mt-2 space-y-1.5 text-xs">
              {(order.payment_deadline.history ?? []).map((e) => (
                <li key={e.id} className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-white/[0.06] bg-black/20 px-3 py-2">
                  <span className="text-slate-200">{e.label ?? e.kind.replaceAll("_", " ")}{e.actor_role ? <span className="ml-2 text-[11px] text-slate-500">({e.actor_role})</span> : null}</span>
                  <span className="text-slate-400">{when(e.created_at)}</span>
                </li>
              ))}
            </ul>
          )}
          <h4 className="mt-4 text-[11px] font-semibold uppercase tracking-[0.12em] text-slate-400">Reported payment status (unverified by BROKA)</h4>
          {order.payment.reports.length === 0 ? <p className="mt-1 text-xs text-slate-500">No payment reports submitted by either party.</p> : (
            <ul className="mt-2 space-y-2 text-xs">
              {order.payment.reports.map((r) => (
                <li key={r.id} className="rounded-lg border border-white/[0.06] bg-black/20 p-3">
                  <p className="font-semibold text-slate-200">{r.kind.replaceAll("_", " ")} <span className="text-[11px] font-normal text-slate-500">({r.actor_role})</span></p>
                  {r.reference ? <p className="mt-1 font-mono text-[11px] text-slate-300">Ref: {r.reference}</p> : null}
                  {r.note ? <p className="mt-1 text-slate-400">{r.note}</p> : null}
                  <p className="mt-1 text-[11px] text-slate-500">{when(r.created_at)}</p>
                </li>
              ))}
            </ul>
          )}
        </SectionCard>
      </div>

      <div className="grid gap-5 lg:grid-cols-3">
        <SectionCard title="Delivery or collection">
          <p className="text-xs text-slate-200">Method: <strong>{order.fulfilment_detail.method}</strong> (requested: {order.fulfilment_detail.requested_method})</p>
          {order.fulfilment_detail.address ? <p className="mt-2 text-xs text-slate-300">Address: {order.fulfilment_detail.address}</p> : null}
          {order.fulfilment_detail.contact_phone ? <p className="mt-1 text-xs text-slate-300">Phone: {order.fulfilment_detail.contact_phone}</p> : null}
          {order.fulfilment_detail.note ? <p className="mt-2 text-xs text-slate-400">Handover note: {order.fulfilment_detail.note}</p> : null}
          {order.fulfilment_detail.dispatch_note ? <p className="mt-1 text-xs text-slate-400">Dispatch note: {order.fulfilment_detail.dispatch_note}</p> : null}
          {order.buyer_note ? <p className="mt-2 text-xs text-slate-400">Buyer note: {order.buyer_note}</p> : null}
          {order.seller_note ? <p className="mt-1 text-xs text-slate-400">Seller note: {order.seller_note}</p> : null}
          {order.decline_reason ? <p className="mt-1 text-xs text-rose-300">Decline reason: {order.decline_reason}</p> : null}
          {order.cancel_reason ? <p className="mt-1 text-xs text-rose-300">Cancel reason: {order.cancel_reason}</p> : null}
          {order.problem ? <p className="mt-2 rounded border border-amber-400/20 p-2 text-xs text-amber-200">Problem reported {when(order.problem.reported_at)}: {order.problem.note}</p> : null}
        </SectionCard>

        <SectionCard title="Inventory reservation history" subtitle={order.inventory_reservations.note}>
          <div className="mb-2 text-[11px] text-slate-400">
            Current stock hold: {order.inventory_reservations.current.map((c) => `${c.stock_state} (${c.reserved_quantity} reserved / ${c.deducted_quantity} deducted)`).join("; ")}
          </div>
          {order.inventory_reservations.derived_history.length === 0 ? <p className="text-xs text-slate-500">No stock-affecting events yet.</p> : (
            <ul className="space-y-1.5 text-xs text-slate-300">
              {order.inventory_reservations.derived_history.map((h) => (
                <li key={h.event_id} className="flex justify-between gap-2"><span>{h.effect.replaceAll("_", " ")}</span><span className="text-slate-500">{when(h.created_at)}</span></li>
              ))}
            </ul>
          )}
        </SectionCard>

        <SectionCard title="Proposals & buyer confirmations">
          <p className="text-[11px] font-semibold uppercase tracking-wider text-slate-400">Seller proposals</p>
          {order.seller_proposals.length === 0 ? <p className="mt-1 text-xs text-slate-500">None yet.</p> : (
            <ul className="mt-1 space-y-1 text-xs text-slate-300">
              {order.seller_proposals.map((e) => <li key={e.id}>{when(e.created_at)} — revision {e.revision ?? "—"} ({e.kind.replaceAll("_", " ")})</li>)}
            </ul>
          )}
          <p className="mt-3 text-[11px] font-semibold uppercase tracking-wider text-slate-400">Buyer confirmations</p>
          {order.buyer_confirmations.length === 0 ? <p className="mt-1 text-xs text-slate-500">Buyer has not confirmed yet.</p> : (
            <ul className="mt-1 space-y-1 text-xs text-slate-300">
              {order.buyer_confirmations.map((e) => <li key={e.id}>{when(e.created_at)} — {e.kind.replaceAll("_", " ")} (revision {e.revision ?? "—"})</li>)}
            </ul>
          )}
        </SectionCard>
      </div>

      <SectionCard title="Order event timeline" subtitle={`${order.timeline.length} lifecycle events`}>
        <ol className="space-y-2 text-xs">
          {order.timeline.map((e) => (
            <li key={e.id} className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-white/[0.05] bg-black/15 px-3 py-2">
              <div>
                <span className="font-medium text-slate-200">{e.label ?? e.kind}</span>
                <span className="ml-2 text-[11px] text-slate-500">{e.actor_role}{e.from_status && e.to_status && e.from_status !== e.to_status ? ` · ${e.from_status} → ${e.to_status}` : ""}</span>
              </div>
              <span className="text-slate-400">{when(e.created_at)}</span>
            </li>
          ))}
        </ol>
      </SectionCard>

      <div className="grid gap-5 lg:grid-cols-2">
        <SectionCard title="Conversation history" subtitle={order.conversation.scope ?? order.conversation.reason}>
          {!order.conversation.available ? (
            <p className="text-xs text-amber-200">{order.conversation.reason ?? "Conversation history requires authorisation."}</p>
          ) : order.conversation.messages.length === 0 ? (
            <p className="text-xs text-slate-500">No messages in this buyer-shop conversation.</p>
          ) : (
            <ul className="space-y-2 text-xs">
              {order.conversation.messages.slice(-50).map((m) => (
                <li key={m.id} className="rounded-lg border border-white/[0.06] bg-black/20 p-2.5">
                  <div className="flex justify-between text-[11px] text-slate-500"><span>{m.role}</span><span>{when(m.created_at)}</span></div>
                  <p className="mt-1 text-slate-200">{m.content ?? `[${m.msg_type ?? "non-text"} message]`}</p>
                </li>
              ))}
            </ul>
          )}
        </SectionCard>

        <SectionCard title="Notification delivery history">
          {order.notifications.length === 0 ? <p className="text-xs text-slate-500">No notifications sent for this order yet.</p> : (
            <ul className="space-y-2 text-xs">
              {order.notifications.map((n) => (
                <li key={n.id} className="rounded-lg border border-white/[0.06] bg-black/20 p-3">
                  <div className="flex justify-between gap-2"><span className="font-semibold text-slate-200">{n.title}</span><ToneTag value={n.push_state === "sent" ? "active" : n.push_state === "failed" ? "suspended" : "info"} label={`push: ${n.push_state}`} /></div>
                  <p className="mt-1 text-slate-400">{n.body}</p>
                  <p className="mt-1 text-[11px] text-slate-500">To {n.recipient_role} · {when(n.created_at)}{n.pushed_at ? ` · Pushed ${when(n.pushed_at)}` : ""}</p>
                </li>
              ))}
            </ul>
          )}
        </SectionCard>
      </div>

      <SectionCard title="Related investigation records" subtitle="Follow a party, shop or listing without searching again.">
        <div className="flex flex-wrap gap-3 text-xs">
          <Link href={`/orders?store_id=${order.store.id}`} className="text-[#a895ff] hover:text-white">All orders from this shop</Link>
          <Link href={`/orders?buyer_id=${order.buyer.id}`} className="text-[#a895ff] hover:text-white">Buyer&apos;s orders across shops</Link>
          <Link href={`/orders?seller_id=${order.seller.id}`} className="text-[#a895ff] hover:text-white">Seller&apos;s orders across shops</Link>
          <Link href={`/listings?store_id=${order.store.id}`} className="text-[#a895ff] hover:text-white">Shop&apos;s listings</Link>
          <Link href={`/listings?seller_id=${order.seller.id}`} className="text-[#a895ff] hover:text-white">Seller&apos;s other listings</Link>
          <Link href={`/complaints?about=${order.buyer.id}`} className="text-[#a895ff] hover:text-white">Complaints about buyer</Link>
          <Link href={`/complaints?about=${order.seller.id}`} className="text-[#a895ff] hover:text-white">Complaints about seller</Link>
        </div>
      </SectionCard>

      {dialog ? (
        <ActionDialog
          title={`${LABELS[dialog]} — ${order.reference}`}
          subtitle="Audited administrative record. Does not change order status, inventory reservations or payment confirmations. Restrict/resolve require reauthentication."
          fields={fieldsFor(dialog)}
          submitLabel={LABELS[dialog]}
          onClose={() => setDialog(null)}
          onSubmit={(values) => submitAction(dialog, values)}
        />
      ) : null}
    </div>
  );
}
