"use client";

import { useMemo, useState } from "react";
import { Eye, Lock, ShieldAlert, X } from "lucide-react";

import { isEndpointMissing, useAdminResource } from "@/hooks/use-admin-resource";
import { Panel } from "@/components/intelligence/visuals";
import { ResourceState, StatusBadge } from "@/components/ui/primitives";
import { RelativeTime } from "@/components/ui/relative-time";

type SelectedThread = { store_id: string; buyer_id: string; store_name: string } | null;

export function ConversationOversightPanel() {
  const [storeFilterInput, setStoreFilterInput] = useState("");
  const [buyerFilterInput, setBuyerFilterInput] = useState("");
  const [days, setDays] = useState("30");
  const [applied, setApplied] = useState({ storeId: "", buyerId: "", days: "30", offset: 0 });
  const [selected, setSelected] = useState<SelectedThread>(null);
  const limit = 30;

  const listQuery = useMemo(() => {
    const q = new URLSearchParams({ days: applied.days, limit: String(limit), offset: String(applied.offset) });
    if (applied.storeId) q.set("store_id", applied.storeId);
    if (applied.buyerId) q.set("buyer_id", applied.buyerId);
    return q;
  }, [applied]);

  const list = useAdminResource("marketplaceConversations", listQuery);
  const canViewMessages = list.data?.can_view_messages === true;

  const threadQuery = useMemo(() => {
    const q = new URLSearchParams({ limit: "100" });
    if (selected) {
      q.set("store_id", selected.store_id);
      q.set("buyer_id", selected.buyer_id);
    }
    return q;
  }, [selected]);

  // Never call the thread endpoint without explicit can_view_messages evidence.
  const threadEnabled = canViewMessages && selected !== null;
  const thread = useAdminResource("marketplaceConversationThread", threadQuery, threadEnabled);

  function applyFilters() {
    setApplied({
      storeId: storeFilterInput.trim(),
      buyerId: buyerFilterInput.trim(),
      days,
      offset: 0,
    });
  }

  return (
    <div className="space-y-5">
      <Panel
        eyebrow="Marketplace oversight"
        title="Store &amp; buyer communication oversight"
        description="Threads between buyers and shops in the negotiation/store messaging system. Metadata is listed without message bodies; reading bodies is separately permissioned and audited."
        actions={
          <div className="flex flex-wrap items-center gap-2 text-xs">
            <input
              type="text"
              value={storeFilterInput}
              onChange={(e) => setStoreFilterInput(e.target.value)}
              placeholder="Store id"
              aria-label="Filter by store id"
              className="focus-ring rounded-lg border border-white/10 bg-[#080a14] px-2.5 py-1.5 text-xs text-slate-200"
            />
            <input
              type="text"
              value={buyerFilterInput}
              onChange={(e) => setBuyerFilterInput(e.target.value)}
              placeholder="Buyer id"
              aria-label="Filter by buyer id"
              className="focus-ring rounded-lg border border-white/10 bg-[#080a14] px-2.5 py-1.5 text-xs text-slate-200"
            />
            <select value={days} onChange={(e) => setDays(e.target.value)} aria-label="Oversight lookback days" className="rounded-lg border border-white/10 bg-[#080a14] px-2.5 py-1.5 text-xs text-slate-200">
              <option value="7">Last 7 days</option>
              <option value="30">Last 30 days</option>
              <option value="90">Last 90 days</option>
            </select>
            <button type="button" onClick={applyFilters} className="focus-ring rounded-lg bg-[#8b75ff] px-3 py-1.5 text-xs font-semibold text-white hover:bg-[#7a64ee]">Apply</button>
          </div>
        }
      >
        <div className="space-y-4">
          {canViewMessages ? (
            <div className="flex items-start gap-2.5 rounded-xl border border-amber-300/20 bg-amber-300/[0.05] p-3 text-xs text-amber-100" data-testid="oversight-audit-notice">
              <ShieldAlert size={15} className="mt-0.5 shrink-0 text-amber-300" aria-hidden="true" />
              <p>
                You hold <code className="font-mono">can_view_order_conversations_admin</code>. Every thread you open is recorded in the immutable audit log (<code className="font-mono">admin_viewed_store_conversation</code>) with your administrator id, IP and timestamp. Threads are shop-wide buyer conversations, not scoped to a single order.
              </p>
            </div>
          ) : (
            <div className="flex items-start gap-2.5 rounded-xl border border-white/10 bg-white/[0.03] p-3 text-xs text-slate-300" data-testid="oversight-permission-notice">
              <Lock size={15} className="mt-0.5 shrink-0 text-slate-400" aria-hidden="true" />
              <p>
                Metadata-only view. Thread metadata is visible to order viewers, but reading message bodies requires <code className="font-mono">can_view_order_conversations_admin</code>. The thread endpoint is not requested and bodies are never shown here.
              </p>
            </div>
          )}

          {list.isLoading ? (
            <ResourceState state="loading" message="Loading conversation thread metadata…" />
          ) : list.isError ? (
            isEndpointMissing(list.error) ? (
              <ResourceState state="unavailable" message="Conversation oversight needs the upgraded BROKA API (GET /admin/marketplace/conversations)." />
            ) : (
              <ResourceState
                state={list.error instanceof Error && "status" in list.error && list.error.status === 403 ? "forbidden" : "error"}
                message={list.error instanceof Error ? list.error.message : "Conversation metadata could not be loaded."}
                action={<button type="button" onClick={() => void list.refetch()} className="focus-ring rounded-lg border border-white/10 px-3 py-1.5 text-xs text-slate-200">Retry</button>}
              />
            )
          ) : list.data ? (
            <>
              <p className="text-xs text-slate-400">{list.data.note}</p>
              {list.data.items.length === 0 ? (
                <ResourceState state="empty" message="No store-to-buyer threads were active in this lookback window." />
              ) : (
                <>
                  <div className="overflow-x-auto">
                    <table className="w-full min-w-[780px] text-left text-xs">
                      <thead>
                        <tr className="border-b border-white/[0.08] text-[10px] uppercase tracking-[0.1em] text-slate-500">
                          <th className="px-3 py-2">Shop</th>
                          <th className="px-3 py-2">Buyer id</th>
                          <th className="px-3 py-2 text-right">Messages</th>
                          <th className="px-3 py-2 text-right">AI-assisted</th>
                          <th className="px-3 py-2">Last activity</th>
                          <th className="px-3 py-2">Actions</th>
                        </tr>
                      </thead>
                      <tbody>
                        {list.data.items.map((row) => {
                          const isSelected = selected?.store_id === row.store_id && selected?.buyer_id === row.buyer_id;
                          return (
                            <tr key={`${row.store_id}:${row.buyer_id}`} className={isSelected ? "bg-[#8b75ff]/10" : "border-b border-white/[0.04] hover:bg-white/[0.02]"}>
                              <td className="px-3 py-2.5">
                                <p className="font-medium text-slate-100">{row.store_name}</p>
                                <p className="font-mono text-[10px] text-slate-500">{row.store_id}</p>
                              </td>
                              <td className="px-3 py-2.5 font-mono text-[11px] text-slate-300">{row.buyer_id}</td>
                              <td className="px-3 py-2.5 text-right font-mono text-slate-100">{row.message_count.toLocaleString("en-KE")}</td>
                              <td className="px-3 py-2.5 text-right font-mono text-slate-300">{row.ai_message_count.toLocaleString("en-KE")}</td>
                              <td className="px-3 py-2.5 text-slate-300">{row.last_message_at ? <RelativeTime iso={row.last_message_at} /> : "—"}</td>
                              <td className="px-3 py-2.5">
                                {canViewMessages ? (
                                  <button
                                    type="button"
                                    onClick={() => setSelected({ store_id: row.store_id, buyer_id: row.buyer_id, store_name: row.store_name })}
                                    aria-pressed={isSelected}
                                    className="focus-ring inline-flex items-center gap-1.5 rounded-lg border border-[#8b75ff]/35 bg-[#8b75ff]/10 px-2.5 py-1 text-[11px] font-semibold text-[#ded8ff] hover:bg-[#8b75ff]/20"
                                  >
                                    <Eye size={12} aria-hidden="true" />Open thread (audited)
                                  </button>
                                ) : (
                                  <span className="text-[10px] text-slate-500">Requires conversation permission</span>
                                )}
                              </td>
                            </tr>
                          );
                        })}
                      </tbody>
                    </table>
                  </div>
                  <div className="flex items-center justify-between border-t border-white/[0.07] pt-3 text-xs text-slate-400">
                    <span>Showing {list.data.items.length} of {list.data.total.toLocaleString("en-KE")} threads</span>
                    <div className="flex items-center gap-2">
                      <button
                        type="button"
                        disabled={applied.offset === 0}
                        onClick={() => setApplied((prev) => ({ ...prev, offset: Math.max(0, prev.offset - limit) }))}
                        className="focus-ring rounded-lg border border-white/10 px-2.5 py-1 disabled:opacity-30"
                      >Previous</button>
                      <button
                        type="button"
                        disabled={applied.offset + limit >= list.data.total}
                        onClick={() => setApplied((prev) => ({ ...prev, offset: prev.offset + limit }))}
                        className="focus-ring rounded-lg border border-white/10 px-2.5 py-1 disabled:opacity-30"
                      >Next threads</button>
                    </div>
                  </div>
                </>
              )}
            </>
          ) : null}
        </div>
      </Panel>

      {selected && canViewMessages ? (
        <Panel
          id="selected-thread"
          eyebrow="Audited thread view"
          title={`Thread: ${selected.store_name} ↔ buyer ${selected.buyer_id.slice(0, 8)}…`}
          description={thread.data?.scope || "Loading messages…"}
          actions={
            <button type="button" onClick={() => setSelected(null)} className="focus-ring inline-flex items-center gap-1 rounded-lg border border-white/10 px-2.5 py-1.5 text-xs text-slate-300 hover:text-white">
              <X size={13} aria-hidden="true" />Close thread
            </button>
          }
        >
          {thread.isLoading ? (
            <ResourceState state="loading" message="Loading audited message content…" />
          ) : thread.isError ? (
            <ResourceState state="error" message={thread.error instanceof Error ? thread.error.message : "Thread content could not be loaded (your permission or session may have changed)."} />
          ) : thread.data ? (
            <div className="space-y-2.5" data-testid="oversight-thread-messages">
              {thread.data.messages.length === 0 ? <p className="text-xs text-slate-400">No messages found for this thread.</p> : null}
              {thread.data.messages.map((m) => (
                <div key={m.id} className="nx-inset p-3 text-xs">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex flex-wrap items-center gap-1.5">
                      <StatusBadge tone={m.role === "seller" ? "info" : m.role === "buyer" ? "neutral" : "success"}>{m.role}</StatusBadge>
                      {m.via_ai ? <StatusBadge tone="warning">AI-assisted</StatusBadge> : null}
                      {m.msg_type && m.msg_type !== "text" ? <span className="text-[10px] text-slate-400">type: {m.msg_type}</span> : null}
                    </div>
                    <span className="text-[10px] text-slate-500">{m.created_at ? <RelativeTime iso={m.created_at} /> : ""}</span>
                  </div>
                  <p className="mt-2 whitespace-pre-wrap break-words leading-5 text-slate-200">{m.content || (m.msg_type && m.msg_type !== "text" ? `[${m.msg_type} message — media URL not rendered in oversight]` : "")}</p>
                </div>
              ))}
            </div>
          ) : null}
        </Panel>
      ) : null}
    </div>
  );
}
