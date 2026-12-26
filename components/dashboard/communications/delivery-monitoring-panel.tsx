"use client";

import { useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { BellRing, Cpu, Mail, MessageSquare, Radio, RefreshCw } from "lucide-react";

import { useAdminCommunicationDetail, useAdminCommunications } from "@/hooks/use-admin-resource";
import { useNotificationHistory } from "@/hooks/use-notifications";
import { ResourceState, StatusBadge } from "@/components/ui/primitives";
import { DeliveryEvidenceGrid } from "@/components/dashboard/communications/delivery-evidence";
import { CrossChannelDeliverySummary } from "@/components/dashboard/communications/cross-channel-delivery-summary";
import { CommunicationDetailDialog } from "@/components/dashboard/communications/communication-detail-dialog";
import { WorkerDiagnosticsDialog } from "@/components/dashboard/communications/worker-diagnostics-dialog";
import { BroadcastDrawer } from "@/components/notifications/broadcast-drawer";
import type { NotificationBroadcast } from "@/lib/api/notification-schemas";
import { formatDateTime } from "@/lib/format";
import { cn } from "@/lib/utils";

function num(value: number | undefined): string {
  return typeof value === "number" && Number.isFinite(value) ? value.toLocaleString("en-KE") : "0";
}

function PushEvidenceBadge({ label, value, caption, tone }: { label: string; value: number | string; caption: string; tone?: string }) {
  return (
    <div className="nx-inset p-3 text-xs">
      <p className="text-[10px] font-bold uppercase tracking-[0.1em] text-slate-400">{label}</p>
      <p className={cn("mt-1 font-mono text-base font-bold", tone ?? "text-white")}>{value}</p>
      <p className="mt-1 text-[10px] leading-4 text-slate-500">{caption}</p>
    </div>
  );
}

function SmsEmailDeliveryBoard({ onOpen }: { onOpen: (broadcast: NotificationBroadcast) => void }) {
  const history = useNotificationHistory({ offset: 0, limit: 15 });

  const summary = useMemo(() => {
    const totals: Record<string, number> = {};
    const reasons: Record<string, number> = {};
    let recipientTotal = 0;
    for (const item of history.data?.items ?? []) {
      recipientTotal += item.delivery.total;
      for (const [status, count] of Object.entries(item.delivery.by_status)) {
        totals[status] = (totals[status] ?? 0) + count;
      }
      for (const [reason, count] of Object.entries(item.delivery.reasons)) {
        reasons[reason] = (reasons[reason] ?? 0) + count;
      }
    }
    const topReasons = Object.entries(reasons).sort((a, b) => b[1] - a[1]).slice(0, 5);
    return { totals, topReasons, recipientTotal, loaded: history.data?.items.length ?? 0, allTotal: history.data?.total ?? 0 };
  }, [history.data]);

  return (
    <section className="nx-panel space-y-4 p-5" aria-label="SMS and email delivery monitoring">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="flex items-center gap-2 text-sm font-semibold text-white">
            <MessageSquare size={15} className="text-[#a895ff]" aria-hidden="true" />
            SMS &amp; Email campaigns delivery
          </h2>
          <p className="mt-1 text-xs text-slate-400">
            Provider acceptance is not delivery. &quot;Delivered&quot; is counted only when the carrier/provider reports delivery; &quot;Opened&quot; reflects tracking evidence where available.
          </p>
        </div>
        <div className="flex items-center gap-2">
          <Link href="/notifications?tab=history" className="focus-ring rounded-lg border border-white/10 bg-white/[0.04] px-3 py-1.5 text-xs font-semibold text-slate-200 hover:bg-white/10">
            Full broadcast history
          </Link>
          <button type="button" onClick={() => void history.refetch()} disabled={history.isFetching} className="focus-ring inline-flex items-center gap-1.5 rounded-lg border border-white/10 bg-white/[0.04] px-3 py-1.5 text-xs text-slate-200 hover:bg-white/10 disabled:opacity-50">
            <RefreshCw size={12} className={history.isFetching ? "animate-spin" : ""} aria-hidden="true" />
            Refresh
          </button>
        </div>
      </div>

      {history.isLoading ? (
        <ResourceState state="loading" message="Loading SMS and email delivery records…" />
      ) : history.isError ? (
        <ResourceState
          state="error"
          message={history.error instanceof Error ? history.error.message : "SMS and email broadcast history is unavailable on this backend."}
          action={<button type="button" onClick={() => void history.refetch()} className="focus-ring rounded-lg border border-white/10 px-3 py-1.5 text-xs text-slate-200">Retry</button>}
        />
      ) : summary.loaded === 0 ? (
        <ResourceState state="empty" message="No SMS or email broadcasts have been created yet." />
      ) : (
        <>
          <p className="text-[11px] text-slate-400">
            Recipient states below aggregate the {summary.loaded} most recent broadcasts ({num(summary.allTotal)} broadcasts total; {num(summary.recipientTotal)} recipient records in this window).
          </p>
          <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-4 lg:grid-cols-7">
            <PushEvidenceBadge label="Created / queued" value={num(summary.totals.pending)} caption="Queued or scheduled for dispatch" tone="text-slate-100" />
            <PushEvidenceBadge label="Submitted" value={num(summary.totals.sending)} caption="Being submitted to provider" tone="text-cyan-200" />
            <PushEvidenceBadge label="Provider accepted" value={num(summary.totals.accepted)} caption="Provider accepted — not proof of delivery" tone="text-cyan-300" />
            <PushEvidenceBadge label="Delivered" value={num(summary.totals.delivered)} caption="Delivery receipt evidence only" tone="text-emerald-300" />
            <PushEvidenceBadge label="Read / opened" value={num(summary.totals.opened)} caption="Reliable open tracking evidence" tone="text-emerald-200" />
            <PushEvidenceBadge label="Failed" value={num(summary.totals.failed)} caption="Permanent or exhausted retries" tone="text-rose-300" />
            <PushEvidenceBadge
              label="Expired / skipped"
              value={num((summary.totals.expired ?? 0) + (summary.totals.skipped ?? 0) + (summary.totals.cancelled ?? 0))}
              caption={`${num(summary.totals.expired)} expired · ${num(summary.totals.skipped)} skipped (consent/opt-out)`}
              tone="text-amber-200"
            />
          </div>
          {summary.topReasons.length > 0 ? (
            <div className="flex flex-wrap items-center gap-2 text-[11px]">
              <span className="text-slate-400">Non-delivery reasons:</span>
              {summary.topReasons.map(([reason, count]) => (
                <span key={reason} className="rounded-md border border-rose-400/20 bg-rose-400/[0.07] px-2 py-0.5 text-rose-100">
                  {reason.replaceAll("_", " ")}: <strong className="font-mono">{num(count)}</strong>
                </span>
              ))}
            </div>
          ) : null}

          <div className="overflow-x-auto">
            <table className="w-full min-w-[860px] text-left text-xs">
              <thead>
                <tr className="border-b border-white/[0.08] text-[10px] uppercase tracking-[0.1em] text-slate-500">
                  <th className="px-3 py-2">Broadcast</th>
                  <th className="px-3 py-2">Channel</th>
                  <th className="px-3 py-2">Status</th>
                  <th className="px-3 py-2">Recipients</th>
                  <th className="px-3 py-2">Accepted</th>
                  <th className="px-3 py-2">Delivered</th>
                  <th className="px-3 py-2">Failed</th>
                  <th className="px-3 py-2">Detail</th>
                </tr>
              </thead>
              <tbody>
                {(history.data?.items ?? []).map((item) => (
                  <tr key={item.id} className="border-b border-white/[0.04] hover:bg-white/[0.02]">
                    <td className="max-w-[260px] px-3 py-2.5">
                      <p className="truncate font-medium text-slate-100">{item.subject || item.preview.slice(0, 60)}</p>
                      <p className="text-[10px] text-slate-500">{item.created_at ? formatDateTime(item.created_at) : "—"}</p>
                      {item.failure_reason ? <p className="mt-0.5 text-[10px] text-rose-300">{item.failure_reason}</p> : null}
                    </td>
                    <td className="px-3 py-2.5 uppercase text-slate-300">{item.channel}</td>
                    <td className="px-3 py-2.5"><StatusBadge tone={item.status === "failed" ? "danger" : item.status === "completed" ? "success" : "info"}>{item.status}</StatusBadge></td>
                    <td className="px-3 py-2.5 font-mono text-slate-200">{num(item.delivery.total)}</td>
                    <td className="px-3 py-2.5 font-mono text-cyan-200">{num(item.delivery.by_status.accepted)}</td>
                    <td className="px-3 py-2.5 font-mono text-emerald-300">{num(item.delivery.delivered)}</td>
                    <td className="px-3 py-2.5 font-mono text-rose-300">{num(item.delivery.failed)}</td>
                    <td className="px-3 py-2.5">
                      <button type="button" onClick={() => onOpen(item)} className="focus-ring rounded-md border border-white/10 px-2.5 py-1 text-[11px] text-slate-200 hover:bg-white/10">
                        Recipients
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </>
      )}
    </section>
  );
}

export function DeliveryMonitoringPanel() {
  const [channelFilter, setChannelFilter] = useState<"all" | "push" | "in_app">("all");
  const [selectedCommId, setSelectedCommId] = useState<string | null>(null);
  const [ledgerCommId, setLedgerCommId] = useState<string | null>(null);
  const [openBroadcast, setOpenBroadcast] = useState<NotificationBroadcast | null>(null);
  const [diagnosticsOpen, setDiagnosticsOpen] = useState(false);

  const params = useMemo(() => {
    const q = new URLSearchParams({ limit: "25", offset: "0" });
    if (channelFilter !== "all") q.set("channel", channelFilter);
    return q;
  }, [channelFilter]);

  const list = useAdminCommunications(params, true);
  const items = useMemo(() => (list.data?.items ?? []).filter((item) => item.channels.length > 0), [list.data]);

  useEffect(() => {
    if (!selectedCommId && items.length > 0) setSelectedCommId(items[0].id);
  }, [items, selectedCommId]);

  const detail = useAdminCommunicationDetail(selectedCommId ?? "", Boolean(selectedCommId));
  const selectedComm = items.find((item) => item.id === selectedCommId) ?? detail.data?.communication;

  return (
    <div className="space-y-5">
      <div className="nx-panel flex flex-wrap items-start justify-between gap-3 border-cyan-400/20 bg-cyan-400/[0.04] p-4 text-xs text-slate-300">
        <div className="max-w-4xl space-y-1">
          <p className="font-semibold text-white">Honest delivery-state definitions (never conflating acceptance with delivery)</p>
          <ul className="grid list-inside list-disc gap-0.5 text-slate-300 sm:grid-cols-2">
            <li><strong>Queued / pending:</strong> created and waiting in the worker pipeline.</li>
            <li><strong>Provider accepted (FCM Accepted):</strong> push service accepted the message — device display is NOT proven.</li>
            <li><strong>In-app reads:</strong> explicit in-app open acknowledgement — reliable read evidence.</li>
            <li><strong>Device delivery:</strong> shown as Unavailable for FCM until real device-delivery evidence exists.</li>
            <li><strong>Failed / retry scheduled:</strong> failure category + retry count on each recipient row; retries use idempotency keys and target only retry-eligible recipients so duplicates are never generated.</li>
            <li><strong>Duplicate detection:</strong> one delivery row per recipient per campaign version; provider message IDs are recorded for diagnostics.</li>
          </ul>
        </div>
        <button type="button" onClick={() => setDiagnosticsOpen(true)} className="focus-ring inline-flex items-center gap-1.5 rounded-lg border border-white/10 bg-white/[0.04] px-3 py-1.5 text-xs font-semibold text-slate-100 hover:bg-white/10">
          <Cpu size={13} className="text-[#a895ff]" aria-hidden="true" />
          Notification worker diagnostics
        </button>
      </div>

      <CrossChannelDeliverySummary />

      <SmsEmailDeliveryBoard onOpen={setOpenBroadcast} />

      <section className="nx-panel space-y-4 p-5" aria-label="Push and in-app delivery monitoring">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 className="flex items-center gap-2 text-sm font-semibold text-white">
              <Radio size={15} className="text-cyan-300" aria-hidden="true" />
              Mobile push (FCM) &amp; in-app delivery
            </h2>
            <p className="mt-1 text-xs text-slate-400">Durable per-device recipient ledgers with failure category, attempt counts, provider message IDs and timestamps.</p>
          </div>
          <select value={channelFilter} onChange={(e) => { setChannelFilter(e.target.value as typeof channelFilter); setSelectedCommId(null); }} aria-label="Delivery monitoring channel filter" className="rounded-lg border border-white/10 bg-[#080a14] px-3 py-1.5 text-xs text-slate-200">
            <option value="all">All channels (push + in-app)</option>
            <option value="push">Mobile push only</option>
            <option value="in_app">In-app feed only</option>
          </select>
        </div>

        {list.isLoading ? (
          <ResourceState state="loading" message="Loading campaigns…" />
        ) : list.isError ? (
          <ResourceState state="error" message={list.error instanceof Error ? list.error.message : "Unable to load service communications."} />
        ) : items.length === 0 ? (
          <ResourceState state="empty" message="No service communication campaigns found for this channel filter." />
        ) : (
          <>
            <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
              <p className="text-slate-300">
                Showing recipient summary for: <strong className="text-white">{selectedComm?.title ?? "Select a campaign below"}</strong>
              </p>
              {selectedCommId ? (
                <button type="button" onClick={() => setLedgerCommId(selectedCommId)} className="focus-ring rounded-lg bg-[#8b75ff] px-3 py-1.5 text-xs font-semibold text-white hover:bg-[#7a64ee]">
                  Open full ledger, failure reasons &amp; safe retry
                </button>
              ) : null}
            </div>
            {detail.isLoading ? (
              <ResourceState state="loading" message="Loading recipient delivery summary…" />
            ) : detail.data ? (
              <DeliveryEvidenceGrid delivery={detail.data.delivery} />
            ) : (
              <p className="text-xs text-slate-400">Delivery summary unavailable for this campaign.</p>
            )}

            <div className="overflow-x-auto">
              <table className="w-full min-w-[820px] text-left text-xs">
                <thead>
                  <tr className="border-b border-white/[0.08] text-[10px] uppercase tracking-[0.1em] text-slate-500">
                    <th className="px-3 py-2">Campaign</th>
                    <th className="px-3 py-2">Channels</th>
                    <th className="px-3 py-2">Status</th>
                    <th className="px-3 py-2">Audience</th>
                    <th className="px-3 py-2">Actions</th>
                  </tr>
                </thead>
                <tbody>
                  {items.map((item) => (
                    <tr key={item.id} className={cn("border-b border-white/[0.04]", item.id === selectedCommId ? "bg-[#8b75ff]/10" : "hover:bg-white/[0.02]")}>
                      <td className="max-w-[300px] px-3 py-2.5">
                        <p className="truncate font-medium text-slate-100">{item.title}</p>
                        <p className="text-[10px] text-slate-500">Published: {item.published_at ? formatDateTime(item.published_at) : "Not published"}</p>
                      </td>
                      <td className="px-3 py-2.5 text-slate-300">{item.channels.join(", ")}</td>
                      <td className="px-3 py-2.5"><StatusBadge tone={item.status === "failed" ? "danger" : item.status === "published" || item.status === "completed" ? "success" : "neutral"}>{item.status}</StatusBadge></td>
                      <td className="px-3 py-2.5 text-slate-300">{item.audience_count !== null ? num(item.audience_count) : "—"}</td>
                      <td className="px-3 py-2.5">
                        <div className="flex flex-wrap gap-2">
                          <button type="button" onClick={() => setSelectedCommId(item.id)} className="focus-ring rounded-md border border-white/10 px-2.5 py-1 text-[11px] text-slate-200 hover:bg-white/10" aria-pressed={item.id === selectedCommId}>
                            Summary
                          </button>
                          <button type="button" onClick={() => setLedgerCommId(item.id)} className="focus-ring rounded-md border border-[#8b75ff]/35 bg-[#8b75ff]/10 px-2.5 py-1 text-[11px] text-[#ded8ff] hover:bg-[#8b75ff]/20">
                            Ledger &amp; retry
                          </button>
                        </div>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </>
        )}
      </section>

      <section className="nx-panel flex flex-wrap items-center justify-between gap-4 p-4 text-xs" aria-label="Browser push delivery overview">
        <div className="flex items-start gap-2.5">
          <BellRing size={16} className="mt-0.5 shrink-0 text-[#c9beff]" aria-hidden="true" />
          <div>
            <p className="font-semibold text-slate-100">Browser Web Push notifications</p>
            <p className="mt-0.5 text-slate-400">
              Browser Web Push carries both broadcast campaigns and transactional / operational alerts to opted-in browser subscriptions via the web-push worker. Push-service acceptance is recorded per attempt and is not proof a browser displayed or opened the message (open events appear under Read / opened above). Failed endpoints are revoked automatically, and subscription consent is checked before every send.
            </p>
          </div>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          {channelFilter === "in_app" ? <Mail size={14} className="text-slate-500" aria-hidden="true" /> : null}
          <Link href="/settings?tab=notifications" className="focus-ring rounded-lg border border-white/10 bg-white/[0.04] px-3 py-1.5 font-semibold text-slate-200 hover:bg-white/10">
            Browser push preferences &amp; registrations
          </Link>
          <Link href="/alerts" className="focus-ring rounded-lg border border-white/10 bg-white/[0.04] px-3 py-1.5 font-semibold text-slate-200 hover:bg-white/10">
            Open persisted alerts
          </Link>
        </div>
      </section>

      {ledgerCommId ? (
        <CommunicationDetailDialog
          communicationId={ledgerCommId}
          isOpen={Boolean(ledgerCommId)}
          onClose={() => { setLedgerCommId(null); void detail.refetch(); void list.refetch(); }}
          onEditDraft={() => undefined}
          onRefreshOverview={() => { void detail.refetch(); void list.refetch(); }}
        />
      ) : null}

      {openBroadcast ? (
        <BroadcastDrawer
          id={openBroadcast.id}
          onClose={() => setOpenBroadcast(null)}
          onDuplicate={() => undefined}
        />
      ) : null}

      {diagnosticsOpen ? (
        <WorkerDiagnosticsDialog isOpen={diagnosticsOpen} onClose={() => setDiagnosticsOpen(false)} />
      ) : null}
    </div>
  );
}
