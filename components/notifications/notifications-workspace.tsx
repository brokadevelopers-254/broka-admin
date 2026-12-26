"use client";

import { History as HistoryIcon, MailCheck, Megaphone, PenSquare } from "lucide-react";
import { useCallback, useState } from "react";

import { PageHeader } from "@/components/intelligence/visuals";
import { BroadcastDrawer } from "@/components/notifications/broadcast-drawer";
import { Composer, type ComposerDraft } from "@/components/notifications/composer";
import { History } from "@/components/notifications/history";
import { SendersPanel } from "@/components/notifications/senders-panel";
import { ResourceState } from "@/components/ui/primitives";
import { isEndpointMissing } from "@/hooks/use-admin-resource";
import { useNotificationConfig, useNotificationHistory, useNotificationSenders } from "@/hooks/use-notifications";
import { cn } from "@/lib/utils";

type Tab = "compose" | "history" | "senders";

const TABS: Array<{ id: Tab; label: string; icon: typeof PenSquare }> = [
  { id: "compose", label: "Compose", icon: PenSquare },
  { id: "history", label: "History", icon: HistoryIcon },
  { id: "senders", label: "Email senders", icon: MailCheck },
];

export function NotificationsWorkspace({
  initialTab = "compose",
  initialChannel = "sms",
}: {
  initialTab?: string;
  initialChannel?: "sms" | "email";
}) {
  const [tab, setTab] = useState<Tab>((["compose", "history", "senders"] as const).includes(initialTab as Tab) ? (initialTab as Tab) : "compose");
  const [openId, setOpenId] = useState<string | null>(null);
  const [draft, setDraft] = useState<ComposerDraft | null>(null);
  const config = useNotificationConfig();
  const senders = useNotificationSenders();
  const active = useNotificationHistory({ state: "active", offset: 0, limit: 1 });
  const activeCount = active.data?.total ?? 0;
  const draftUsed = useCallback(() => setDraft(null), []);

  if (config.error && isEndpointMissing(config.error)) {
    return (
      <div className="space-y-6">
        <Header />
        <ResourceState state="unavailable" message="This needs the upgraded BROKA API (GET /admin/notifications/config). Deploy the backend, then reload." />
      </div>
    );
  }

  return (
    <div className="space-y-6">
      <Header />
      <div role="tablist" aria-label="Notifications" className="flex flex-wrap gap-2">
        {TABS.map((item) => {
          const Icon = item.icon;
          const selected = tab === item.id;
          return (
            <button key={item.id} type="button" role="tab" aria-selected={selected} aria-controls={`panel-${item.id}`} id={`tab-${item.id}`}
              onClick={() => setTab(item.id)}
              className={cn(
                "focus-ring inline-flex items-center gap-2 rounded-lg border px-4 py-2 text-xs font-semibold transition",
                selected ? "border-[#8b75ff]/60 bg-[#8b75ff]/15 text-white" : "border-white/10 bg-white/[0.03] text-slate-400 hover:text-white",
              )}>
              <Icon size={14} aria-hidden="true" />
              {item.label}
              {item.id === "history" && activeCount ? (
                <span className="rounded-full bg-amber-300/20 px-1.5 text-[10px] text-amber-100" aria-label={`${activeCount} sending or scheduled`}>{activeCount}</span>
              ) : null}
            </button>
          );
        })}
      </div>

      {config.error && !isEndpointMissing(config.error) ? (
        <ResourceState state="error" message={config.error.message} action={<button type="button" className="focus-ring text-xs font-semibold text-[#a895ff]" onClick={() => config.refetch()}>Try again</button>} />
      ) : null}

      <div role="tabpanel" id={`panel-${tab}`} aria-labelledby={`tab-${tab}`}>
        {tab === "compose" ? (
          <Composer
            key={initialChannel}
            config={config.data}
            initialChannel={initialChannel}
            senders={senders.data?.items ?? []}
            draft={draft}
            onDraftUsed={draftUsed}
            onOpenBroadcast={setOpenId}
            onManageSenders={() => setTab("senders")}
          />
        ) : null}
        {tab === "history" ? <History onOpen={setOpenId} /> : null}
        {tab === "senders" ? <SendersPanel /> : null}
      </div>

      {openId ? (
        <BroadcastDrawer
          id={openId}
          onClose={() => setOpenId(null)}
          onDuplicate={(next) => { setOpenId(null); setDraft(next); setTab("compose"); }}
        />
      ) : null}
    </div>
  );
}

function Header() {
  return (
    <PageHeader
      accent="azure"
      eyebrow="Respond"
      title="Notifications"
      icon={<Megaphone size={14} />}
      description="Text or email your users. Announcements reach every eligible user; promotions reach only the people who agreed to offers. Nothing goes to an unverified address, and every email can be unsubscribed from."
    />
  );
}
