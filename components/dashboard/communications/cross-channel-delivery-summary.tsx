"use client";

import { useMemo, useState, type ReactNode } from "react";
import { BellRing, Mail, MessageSquare, Radio, RefreshCw, Smartphone } from "lucide-react";

import { isEndpointMissing, useAdminResource } from "@/hooks/use-admin-resource";
import { ResourceState, StatusBadge } from "@/components/ui/primitives";
import type { DeliverySummary } from "@/lib/api/phase4-schemas";
import { cn } from "@/lib/utils";

type LedgerChannel = DeliverySummary["channels"]["sms"];

function fmt(n: number | undefined | null): string {
  return typeof n === "number" && Number.isFinite(n) ? n.toLocaleString("en-KE") : "0";
}

function EvidenceTile({ label, value, caption, tone }: { label: string; value: number; caption: string; tone?: string }) {
  return (
    <div className="nx-inset p-3 text-xs">
      <p className="text-[10px] font-bold uppercase tracking-[0.08em] text-slate-400">{label}</p>
      <p className={cn("mt-1 font-mono text-lg font-bold tabular-nums", tone ?? "text-white")}>{fmt(value)}</p>
      <p className="mt-1 text-[10px] leading-4 text-slate-500">{caption}</p>
    </div>
  );
}

function LedgerChannelCard({
  channelKey,
  title,
  icon,
  data,
}: {
  channelKey: string;
  title: string;
  icon: ReactNode;
  data: LedgerChannel;
}) {
  return (
    <section className="nx-panel space-y-4 p-5" aria-label={`${title} delivery evidence`} data-testid={`delivery-channel-${channelKey}`}>
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h3 className="flex items-center gap-2 text-sm font-semibold text-white">{icon}{title}</h3>
        <div className="flex flex-wrap items-center gap-1.5 text-[10px]">
          {Object.entries(data.providers).map(([provider, count]) => (
            <span key={provider} className="rounded border border-white/10 bg-white/[0.03] px-1.5 py-0.5 font-mono text-slate-300">{provider}: {fmt(count)}</span>
          ))}
        </div>
      </div>

      <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-3 lg:grid-cols-4">
        <EvidenceTile label="Created" value={data.created} caption="Recipient × channel rows created in window" />
        <EvidenceTile label="Queued / pending" value={data.queued_pending} caption={`${fmt(data.scheduled_retries_due_later)} scheduled retry/quiet-hold waiting`} />
        <EvidenceTile label="Submitted (in-flight)" value={data.sending_in_flight} caption="Being sent to provider now" tone="text-cyan-200" />
        <EvidenceTile
          label="Provider accepted"
          value={data.provider_accepted_rows}
          caption={`Accepted by provider — NOT delivery. ${fmt(data.provider_accepted_not_yet_delivered)} accepted & not yet delivered.`}
          tone="text-cyan-300"
        />
        <EvidenceTile
          label="Delivered (timestamp)"
          value={data.delivered_timestamp_rows}
          caption={`delivered_at evidence${data.delivered_status_without_timestamp ? ` (+${fmt(data.delivered_status_without_timestamp)} status-only rows without timestamp)` : ""}`}
          tone="text-emerald-300"
        />
        <EvidenceTile label="Read / opened" value={data.read_opened_timestamp_rows} caption="Reliable opened_at timestamp evidence" tone="text-emerald-200" />
        <EvidenceTile label="Failed" value={data.failed} caption="Terminal failure after retries" tone="text-rose-300" />
        <EvidenceTile label="Expired" value={data.expired} caption="TTL / campaign window expired" tone="text-amber-200" />
        <EvidenceTile label="Skipped (opt-out)" value={data.skipped_opted_out} caption={`${fmt(data.skipped)} total skipped; opt-out consent enforced`} tone="text-slate-200" />
        <EvidenceTile label="Superseded / collapsed" value={data.superseded_collapsed} caption="Replaced by newer collapse_key (duplicate guard)" />
        <EvidenceTile label="Simulated" value={data.simulated} caption="Simulated provider output — not sent externally" tone="text-purple-200" />
      </div>

      <div className="flex flex-wrap items-center justify-between gap-2 border-t border-white/[0.05] pt-3 text-[11px] text-slate-400">
        <span>
          Source split — Broadcast created <strong className="font-mono text-slate-200">{fmt(data.broadcast.created)}</strong> (accepted {fmt(data.broadcast.accepted)}, delivered status {fmt(data.broadcast.delivered)}) · Transactional created <strong className="font-mono text-slate-200">{fmt(data.transactional.created)}</strong> (accepted {fmt(data.transactional.accepted)}, delivered status {fmt(data.transactional.delivered)})
        </span>
        <span>
          Retries: <strong className="font-mono text-slate-200">{fmt(data.retried_rows)}</strong> retried rows (max {data.max_attempts}, avg {data.avg_attempts ?? "—"}) · Duplicate idempotency rows: <strong className={cn("font-mono", data.duplicate_idempotency_rows === 0 ? "text-emerald-300" : "text-rose-300")}>{fmt(data.duplicate_idempotency_rows)}</strong> (DB UNIQUE)
        </span>
      </div>
    </section>
  );
}

export function CrossChannelDeliverySummary() {
  const [days, setDays] = useState("7");
  const query = useMemo(() => new URLSearchParams({ days }), [days]);
  const summary = useAdminResource("deliverySummary", query);
  const data = summary.data;

  return (
    <section className="space-y-5" aria-label="Cross-channel delivery summary">
      <div className="nx-panel space-y-3 p-5 text-xs">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div className="max-w-3xl">
            <h2 className="text-sm font-semibold text-white">Unified cross-channel delivery summary</h2>
            <p className="mt-1 text-slate-400">
              Aggregated from durable delivery ledgers (not just the last page of campaigns). Provider acceptance is reported strictly apart from delivery timestamps and read/open evidence.
            </p>
          </div>
          <div className="flex items-center gap-2">
            <label className="inline-flex items-center gap-2 text-xs text-slate-400">Window
              <select value={days} onChange={(e) => setDays(e.target.value)} className="rounded-lg border border-white/10 bg-[#080a14] px-2.5 py-1.5 text-xs text-slate-200">
                <option value="1">Last 24 hours</option>
                <option value="7">Last 7 days</option>
                <option value="30">Last 30 days</option>
              </select>
            </label>
            <button type="button" onClick={() => void summary.refetch()} disabled={summary.isFetching} className="focus-ring inline-flex items-center gap-1.5 rounded-lg border border-white/10 bg-white/[0.04] px-3 py-1.5 text-xs text-slate-200 hover:bg-white/10 disabled:opacity-50">
              <RefreshCw size={12} className={summary.isFetching ? "animate-spin" : ""} aria-hidden="true" />Refresh
            </button>
          </div>
        </div>
        {data ? (
          <div className="flex flex-wrap gap-2 text-[11px] text-slate-400">
            <span className="rounded-md bg-white/[0.04] px-2 py-1">Created: delivery plan rows added</span>
            <span className="rounded-md bg-cyan-400/[0.07] px-2 py-1 text-cyan-100">Accepted: provider took it — device/inbox arrival unproven</span>
            <span className="rounded-md bg-emerald-400/[0.07] px-2 py-1 text-emerald-100">Delivered: requires delivery evidence / timestamp</span>
          </div>
        ) : null}
      </div>

      {summary.isLoading ? (
        <ResourceState state="loading" message="Aggregating cross-channel delivery ledgers…" />
      ) : summary.isError ? (
        isEndpointMissing(summary.error) ? (
          <ResourceState state="unavailable" message="Cross-channel delivery summary needs the upgraded BROKA API (GET /admin/delivery/summary). Per-campaign ledgers below still work." />
        ) : (
          <ResourceState
            state="error"
            message={summary.error instanceof Error ? summary.error.message : "Cross-channel delivery summary could not be loaded. Per-campaign ledgers below remain available."}
            action={<button type="button" onClick={() => void summary.refetch()} className="focus-ring rounded-lg border border-white/10 px-3 py-1.5 text-xs text-slate-200">Retry summary</button>}
          />
        )
      ) : data ? (
        <>
          <div className="space-y-5">
            <LedgerChannelCard channelKey="sms" title="SMS (all sources: broadcast + transactional)" icon={<MessageSquare size={15} className="text-[#a895ff]" aria-hidden="true" />} data={data.channels.sms} />
            <LedgerChannelCard channelKey="email" title="Email (all sources: broadcast + transactional)" icon={<Mail size={15} className="text-cyan-300" aria-hidden="true" />} data={data.channels.email} />
            <LedgerChannelCard channelKey="web_push" title="Browser Web Push (VAPID web-push worker)" icon={<BellRing size={15} className="text-[#c9beff]" aria-hidden="true" />} data={data.channels.web_push} />
          </div>

          <section className="nx-panel space-y-4 p-5" aria-label="Mobile push (FCM) delivery evidence" data-testid="delivery-channel-mobile_push">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <h3 className="flex items-center gap-2 text-sm font-semibold text-white"><Smartphone size={15} className="text-emerald-300" aria-hidden="true" />Mobile push (FCM) — service communication recipients</h3>
              <StatusBadge tone="info">Provider accepted ≠ device delivery</StatusBadge>
            </div>
            <p className="text-xs text-slate-400">
              FCM returns a message id on acceptance — it does not prove a device displayed the notification. BROKA keeps these recipients in <code className="font-mono">provider_accepted</code> unless separate delivery evidence arrives.
            </p>
            <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-3 lg:grid-cols-4">
              <EvidenceTile label="Created (recipient plans)" value={data.channels.mobile_push.created} caption="Push-enabled campaign recipients" />
              <EvidenceTile label="Queued" value={data.channels.mobile_push.queued} caption={`${fmt(data.channels.mobile_push.retry_scheduled)} scheduled for retry`} />
              <EvidenceTile label="Submitted / sending" value={data.channels.mobile_push.sending} caption="Being submitted to FCM" tone="text-cyan-200" />
              <EvidenceTile label="Provider accepted" value={data.channels.mobile_push.provider_accepted_status} caption="FCM message id received — NOT device delivery" tone="text-cyan-300" />
              <EvidenceTile label="Delivered (timestamp)" value={data.channels.mobile_push.delivered_timestamp_rows} caption="delivered_at evidence only" tone="text-emerald-300" />
              <EvidenceTile label="Read (read_at)" value={data.channels.mobile_push.read_at_rows} caption="Authenticated in-app read acknowledgement" tone="text-emerald-200" />
              <EvidenceTile label="Failed (recipient rows)" value={data.channels.mobile_push.failed} caption="See device-attempt note on multi-device suppression" tone="text-rose-300" />
              <EvidenceTile label="Retried rows" value={data.channels.mobile_push.retried_rows} caption={`Max ${data.channels.mobile_push.max_attempts} attempts on a recipient`} />
            </div>
            <div className="rounded-xl border border-white/[0.07] bg-white/[0.02] p-3 text-[11px] text-slate-400">
              <p>
                Device attempts in window: <strong className="font-mono text-slate-200">{fmt(data.channels.mobile_push.device_attempts.total)}</strong> total · accepted {fmt(data.channels.mobile_push.device_attempts.provider_accepted)} · failed {fmt(data.channels.mobile_push.device_attempts.failed)} · retry scheduled {fmt(data.channels.mobile_push.device_attempts.retry_scheduled)} · devices with provider message id {fmt(data.channels.mobile_push.provider_message_id_rows)}.
              </p>
              <p className="mt-1">
                Per-device failed counts include deliberate duplicate suppression when another device on the same recipient already succeeded. {data.channels.mobile_push.suppressed_for_duplicate}
              </p>
            </div>
          </section>

          <div className="grid gap-5 xl:grid-cols-2">
            <section className="nx-panel space-y-4 p-5" aria-label="In-app feed delivery evidence" data-testid="delivery-channel-in_app">
              <h3 className="flex items-center gap-2 text-sm font-semibold text-white"><Radio size={15} className="text-[#a895ff]" aria-hidden="true" />In-app feed &amp; read acknowledgements</h3>
              <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-3">
                <EvidenceTile label="Created" value={data.channels.in_app.created} caption="In-app delivery plans" />
                <EvidenceTile label="Queued" value={data.channels.in_app.queued} caption="Waiting to publish" />
                <EvidenceTile label="Delivered in feed" value={data.channels.in_app.delivered_in_feed} caption="Available in user inbox" tone="text-emerald-300" />
                <EvidenceTile label="Read (read_at)" value={data.channels.in_app.read_at_rows} caption="Explicit read_at acknowledgement" tone="text-emerald-200" />
                <EvidenceTile label="Failed" value={data.channels.in_app.failed} caption="Failed in-app deliveries" tone="text-rose-300" />
              </div>
            </section>

            <section className="nx-panel space-y-4 p-5" aria-label="Announcement campaign summary">
              <h3 className="text-sm font-semibold text-white">Platform announcements &amp; campaign states</h3>
              <p className="text-xs text-slate-400"><strong className="font-mono text-white">{fmt(data.channels.announcements.total_created)}</strong> service communications created in the last {data.window_days} days.</p>
              <div className="flex flex-wrap gap-2 text-[11px]">
                {data.channels.announcements.campaigns.map((c) => (
                  <span key={`${c.type}:${c.status}`} className="rounded-lg border border-white/10 bg-white/[0.03] px-2 py-1 text-slate-300">
                    {c.type} · {c.status}: <strong className="font-mono text-white">{c.count}</strong>
                  </span>
                ))}
                {data.channels.announcements.campaigns.length === 0 ? <span className="text-slate-500">No campaigns created in this window.</span> : null}
              </div>
            </section>
          </div>

          <section className="nx-panel space-y-3 p-5" aria-label="Delivery failure reasons and retry diagnostics">
            <div>
              <h3 className="text-sm font-semibold text-white">Failure reasons (safe codes only)</h3>
              <p className="mt-0.5 text-xs text-slate-400">Failure categories and provider error codes — phone numbers, email addresses and message bodies are never shown here.</p>
            </div>
            {data.failure_reasons.length === 0 ? (
              <p className="text-xs text-slate-500">No terminal delivery failure reasons recorded in this window.</p>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full min-w-[640px] text-left text-xs">
                  <thead>
                    <tr className="border-b border-white/[0.08] text-[10px] uppercase tracking-[0.1em] text-slate-500">
                      <th className="px-3 py-2">Channel</th>
                      <th className="px-3 py-2">Category</th>
                      <th className="px-3 py-2">Code</th>
                      <th className="px-3 py-2">Provider</th>
                      <th className="px-3 py-2 text-right">Count</th>
                    </tr>
                  </thead>
                  <tbody>
                    {data.failure_reasons.map((f, i) => (
                      <tr key={`${f.channel}-${f.category}-${f.code}-${i}`} className="border-b border-white/[0.04]">
                        <td className="px-3 py-2 font-mono text-slate-200">{f.channel}</td>
                        <td className="px-3 py-2 text-slate-200">{f.category.replaceAll("_", " ")}</td>
                        <td className="px-3 py-2 font-mono text-[11px] text-rose-200">{f.code || "—"}</td>
                        <td className="px-3 py-2 text-slate-300">{f.provider || "—"}</td>
                        <td className="px-3 py-2 text-right font-mono font-semibold text-white">{fmt(f.count)}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </section>

          <section className="nx-panel space-y-3 p-5" aria-label="Consent and opt-out safeguards">
            <h3 className="text-sm font-semibold text-white">Consent &amp; opt-out safeguard evidence</h3>
            {data.consent_events.length === 0 ? (
              <p className="text-xs text-slate-500">No notification preference changes recorded in this window.</p>
            ) : (
              <div className="flex flex-wrap gap-2 text-xs">
                {data.consent_events.map((ev, i) => (
                  <span key={`${ev.preference}-${ev.enabled}-${i}`} className={cn("rounded-lg border px-2.5 py-1", ev.enabled ? "border-emerald-400/20 bg-emerald-400/[0.06] text-emerald-100" : "border-amber-300/20 bg-amber-300/[0.06] text-amber-100")}>
                    {ev.preference}: {ev.enabled ? "opted in / enabled" : "opted out / disabled"} ({fmt(ev.count)})
                  </span>
                ))}
              </div>
            )}
          </section>
        </>
      ) : null}
    </section>
  );
}
