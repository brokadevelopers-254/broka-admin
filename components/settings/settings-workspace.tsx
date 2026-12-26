"use client";

import { useEffect, useMemo, useState } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { useRouter } from "next/navigation";
import Link from "next/link";
import { Bell, CheckCircle2, Lock, RefreshCw, Settings, ShieldCheck, SlidersHorizontal, UserCog, UserRound } from "lucide-react";

import { PageHeader } from "@/components/intelligence/visuals";
import { ResourceState, StatusBadge, UnavailablePanel } from "@/components/ui/primitives";
import { useAdminResource } from "@/hooks/use-admin-resource";
import { governanceRequest } from "@/lib/api/governance-client";
import {
  AdminProfileOutSchema,
  NotificationPrefsOutSchema,
  UiPreferencesOutSchema,
  type AdminAuthStatus,
  type NotificationPrefsOut,
  type UiPreferences,
} from "@/lib/api/governance-schemas";
import { useUiPreferences } from "@/components/layout/preferences-context";
import { SecurityCenter } from "@/components/dashboard/security/security-center";
import { cn } from "@/lib/utils";
import { formatDateTime } from "@/lib/format";

export type SettingsTab = "preferences" | "account" | "platform" | "security" | "notifications";

const SETTINGS_TABS: Array<{ id: SettingsTab; label: string; description: string; icon: typeof Settings }> = [
  { id: "preferences", label: "Personal preferences", description: "Display density, motion and assistant prompt defaults for your browser session.", icon: SlidersHorizontal },
  { id: "account", label: "Account settings", description: "Your administrator identity, display name, role assignments and permissions.", icon: UserRound },
  { id: "platform", label: "Platform configuration", description: "Non-secret, server-owned deployment configuration (read-only).", icon: Settings },
  { id: "security", label: "Security configuration", description: "MFA, sessions, administrators, roles, approvals and security policy.", icon: ShieldCheck },
  { id: "notifications", label: "Notification preferences", description: "Your own consent-based delivery preferences and browser push registrations.", icon: Bell },
];

function normaliseTab(value?: string): SettingsTab {
  return SETTINGS_TABS.some((t) => t.id === value) ? (value as SettingsTab) : "preferences";
}

export function SettingsWorkspace({
  initialStatus,
  displayName,
  initialTab = "preferences",
  initialView,
}: {
  initialStatus: AdminAuthStatus | null;
  displayName: string;
  initialTab?: string;
  initialView?: string;
}) {
  const activeTab = normaliseTab(initialTab);

  return (
    <div className="space-y-6">
      <PageHeader
        accent="azure"
        eyebrow="System & Security · Settings"
        title="Settings"
        description="Personal display preferences, your administrator account, server-owned configuration, security controls and your own notification consent settings. Secrets and environment variables are never editable here."
        icon={<Settings size={14} />}
      />

      <nav aria-label="Settings sections" className="flex flex-wrap gap-2">
        {SETTINGS_TABS.map((item) => {
          const Icon = item.icon;
          const selected = activeTab === item.id;
          return (
            <Link
              key={item.id}
              href={`/settings?tab=${item.id}`}
              aria-current={selected ? "page" : undefined}
              className={cn(
                "focus-ring inline-flex items-center gap-2 rounded-lg border px-3.5 py-2 text-xs font-semibold transition",
                selected
                  ? "border-[#8b75ff]/60 bg-[#8b75ff]/15 text-white"
                  : "border-white/10 bg-white/[0.03] text-slate-400 hover:text-white",
              )}
            >
              <Icon size={14} aria-hidden="true" />
              {item.label}
            </Link>
          );
        })}
      </nav>

      <p className="text-xs text-slate-400">{SETTINGS_TABS.find((t) => t.id === activeTab)?.description}</p>

      {activeTab === "preferences" ? <PersonalPreferencesPanel /> : null}
      {activeTab === "account" ? <AccountPanel initialStatus={initialStatus} displayName={displayName} /> : null}
      {activeTab === "platform" ? <PlatformConfigPanel /> : null}
      {activeTab === "security" ? (
        initialStatus ? (
          <SecurityCenter
            initialStatus={initialStatus}
            displayName={displayName}
            initialTab={securityView(initialView)}
          />
        ) : (
          <UnavailablePanel
            title="Security configuration needs the upgraded backend"
            detail="This deployment's BROKA API does not expose /admin/auth/status yet. MFA, session management, approvals and role administration activate automatically once the backend upgrade is deployed."
          />
        )
      ) : null}
      {activeTab === "notifications" ? <NotificationPreferencesPanel /> : null}
    </div>
  );
}

function securityView(view?: string): "overview" | "approvals" | "administrators" | "roles" | "mass" | "policy" {
  const allowed = ["overview", "approvals", "administrators", "roles", "mass", "policy"] as const;
  return (allowed as readonly string[]).includes(view ?? "") ? (view as (typeof allowed)[number]) : "overview";
}

function PersonalPreferencesPanel() {
  const { preferences, setPreferences } = useUiPreferences();
  const [draft, setDraft] = useState<UiPreferences>(preferences);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<{ tone: "success" | "danger"; text: string } | null>(null);

  useEffect(() => { setDraft(preferences); }, [preferences]);

  const dirty = draft.density !== preferences.density
    || draft.reduce_motion !== preferences.reduce_motion
    || draft.show_assistant_prompts !== preferences.show_assistant_prompts;

  async function save() {
    setBusy(true);
    setMessage(null);
    try {
      const raw = await governanceRequest("admin/governance/preferences", {
        density: draft.density,
        reduce_motion: draft.reduce_motion,
        show_assistant_prompts: draft.show_assistant_prompts,
      });
      const parsed = UiPreferencesOutSchema.parse(raw);
      setPreferences(parsed.preferences);
      setDraft(parsed.preferences);
      setMessage({ tone: "success", text: "Personal preferences saved to your administrator profile and applied now." });
    } catch (error) {
      setMessage({ tone: "danger", text: error instanceof Error ? error.message : "Could not save personal preferences." });
    } finally {
      setBusy(false);
    }
  }

  return (
    <section className="nx-panel max-w-2xl space-y-5 p-5" aria-label="Personal preferences form">
      <fieldset className="space-y-2">
        <legend className="text-xs font-semibold text-slate-100">Information density</legend>
        <p className="text-xs text-slate-400">Compact density tightens panel and table spacing on desktop so more operational rows fit on screen.</p>
        <div className="mt-2 flex flex-wrap gap-3">
          {(["comfortable", "compact"] as const).map((value) => (
            <label key={value} className={cn("flex cursor-pointer items-center gap-2 rounded-lg border px-3.5 py-2 text-xs", draft.density === value ? "border-[#8b75ff]/60 bg-[#8b75ff]/10 text-white" : "border-white/10 text-slate-300")}>
              <input type="radio" name="density" value={value} checked={draft.density === value} onChange={() => setDraft((d) => ({ ...d, density: value }))} />
              {value === "comfortable" ? "Comfortable (default)" : "Compact"}
            </label>
          ))}
        </div>
      </fieldset>

      <div className="space-y-3 border-t border-white/[0.06] pt-4 text-xs">
        <label className="flex items-start gap-3 text-slate-200">
          <input type="checkbox" checked={draft.reduce_motion} onChange={(e) => setDraft((d) => ({ ...d, reduce_motion: e.target.checked }))} className="mt-0.5 h-4 w-4 accent-[#8b75ff]" />
          <span>
            <span className="block font-semibold">Reduce interface motion</span>
            <span className="mt-0.5 block text-slate-400">Disables non-essential entrance and decorative animations on top of your operating system&apos;s reduced-motion setting.</span>
          </span>
        </label>
        <label className="flex items-start gap-3 text-slate-200">
          <input type="checkbox" checked={draft.show_assistant_prompts} onChange={(e) => setDraft((d) => ({ ...d, show_assistant_prompts: e.target.checked }))} className="mt-0.5 h-4 w-4 accent-[#8b75ff]" />
          <span>
            <span className="block font-semibold">Show suggested assistant prompts</span>
            <span className="mt-0.5 block text-slate-400">Shows contextual starter questions in the persistent assistant side panel. You can still type your own questions.</span>
          </span>
        </label>
      </div>

      {message ? (
        <p role={message.tone === "danger" ? "alert" : "status"} className={cn("rounded-lg border px-3 py-2 text-xs", message.tone === "success" ? "border-emerald-400/25 bg-emerald-400/10 text-emerald-200" : "border-rose-400/25 bg-rose-400/10 text-rose-200")}>
          {message.text}
        </p>
      ) : null}

      <div className="flex items-center gap-3">
        <button type="button" onClick={save} disabled={busy || !dirty} className="focus-ring rounded-lg bg-[#8b75ff] px-4 py-2 text-xs font-semibold text-white disabled:opacity-40">
          {busy ? "Saving…" : "Save preferences"}
        </button>
        <span className="text-[11px] text-slate-500">Stored per administrator in the BROKA database, never in browser storage.</span>
      </div>
    </section>
  );
}

function AccountPanel({ initialStatus, displayName }: { initialStatus: AdminAuthStatus | null; displayName: string }) {
  const router = useRouter();
  const [name, setName] = useState(displayName);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<{ tone: "success" | "danger"; text: string } | null>(null);
  const [showPermissions, setShowPermissions] = useState(false);

  async function save(event: React.FormEvent) {
    event.preventDefault();
    setMessage(null);
    const trimmed = name.trim().replace(/\s+/g, " ");
    if (trimmed.length < 2 || trimmed.length > 80) {
      setMessage({ tone: "danger", text: "Display name must be between 2 and 80 characters." });
      return;
    }
    setBusy(true);
    try {
      const raw = await governanceRequest("admin/governance/profile", { display_name: trimmed });
      const parsed = AdminProfileOutSchema.parse(raw);
      setName(parsed.display_name);
      setMessage({ tone: "success", text: parsed.updated ? "Display name updated and recorded in the audit log. Refreshing shell…" : "No change: that is already your display name." });
      router.refresh();
    } catch (error) {
      setMessage({ tone: "danger", text: error instanceof Error ? error.message : "Could not update display name." });
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="grid gap-5 lg:grid-cols-2">
      <section className="nx-panel space-y-4 p-5" aria-label="Administrator profile">
        <div className="flex items-center gap-2">
          <UserCog size={16} className="text-[#c9beff]" aria-hidden="true" />
          <h2 className="text-sm font-semibold text-white">Profile &amp; display name</h2>
        </div>
        <form onSubmit={save} className="space-y-3">
          <label className="block text-xs text-slate-300">
            <span className="mb-1.5 block font-semibold">Display name</span>
            <input value={name} onChange={(e) => setName(e.target.value)} minLength={2} maxLength={80} required className="h-10 w-full rounded-lg border border-white/10 bg-black/25 px-3 text-sm text-slate-100 outline-none focus:border-[#8b75ff]/60" />
          </label>
          <p className="text-[11px] text-slate-500">Email, phone number and password changes go through verified account security flows — they cannot be changed arbitrarily here.</p>
          {message ? (
            <p role={message.tone === "danger" ? "alert" : "status"} className={cn("rounded-lg border px-3 py-2 text-xs", message.tone === "success" ? "border-emerald-400/25 bg-emerald-400/10 text-emerald-200" : "border-rose-400/25 bg-rose-400/10 text-rose-200")}>
              {message.text}
            </p>
          ) : null}
          <button type="submit" disabled={busy} className="focus-ring rounded-lg bg-[#8b75ff] px-4 py-2 text-xs font-semibold text-white disabled:opacity-40">
            {busy ? "Saving…" : "Update display name"}
          </button>
        </form>
      </section>

      <section className="nx-panel space-y-4 p-5" aria-label="Role and session facts">
        <div className="flex items-center gap-2">
          <ShieldCheck size={16} className="text-emerald-300" aria-hidden="true" />
          <h2 className="text-sm font-semibold text-white">Role, MFA &amp; session</h2>
        </div>
        {initialStatus ? (
          <dl className="space-y-2.5 text-xs">
            <div className="flex flex-wrap justify-between gap-2"><dt className="text-slate-400">Assigned roles</dt><dd className="font-medium text-slate-100">{initialStatus.roles.join(", ") || "Administrator"}</dd></div>
            <div className="flex flex-wrap justify-between gap-2"><dt className="text-slate-400">MFA status</dt><dd><StatusBadge tone={initialStatus.mfa_status === "verified" ? "success" : "warning"}>{initialStatus.mfa_status}</StatusBadge></dd></div>
            <div className="flex flex-wrap justify-between gap-2"><dt className="text-slate-400">Recovery codes remaining</dt><dd className="font-mono text-slate-100">{initialStatus.recovery_codes_remaining}</dd></div>
            <div className="flex flex-wrap justify-between gap-2"><dt className="text-slate-400">Effective permissions</dt><dd className="font-mono text-slate-100">{initialStatus.permissions.length}</dd></div>
            <div className="flex flex-wrap justify-between gap-2"><dt className="text-slate-400">Session started</dt><dd className="text-slate-200">{initialStatus.session_started_at ? formatDateTime(initialStatus.session_started_at) : "Unavailable"}</dd></div>
            <div className="flex flex-wrap justify-between gap-2"><dt className="text-slate-400">User ID</dt><dd className="font-mono text-[11px] text-slate-300">{initialStatus.user_id}</dd></div>
          </dl>
        ) : (
          <p className="text-xs text-slate-400">Role and MFA facts are unavailable because /admin/auth/status is not served by this backend.</p>
        )}
        {initialStatus ? (
          <div>
            <button type="button" onClick={() => setShowPermissions((v) => !v)} className="focus-ring text-xs font-semibold text-[#c9beff] hover:text-white" aria-expanded={showPermissions}>
              {showPermissions ? "Hide permission strings" : "View effective permission strings"}
            </button>
            {showPermissions ? (
              <ul className="mt-2 flex max-h-44 flex-wrap gap-1.5 overflow-y-auto" aria-label="Effective permissions">
                {initialStatus.permissions.map((p) => <li key={p} className="rounded bg-white/[0.05] px-1.5 py-0.5 font-mono text-[10px] text-slate-300">{p}</li>)}
              </ul>
            ) : null}
            <p className="mt-3 text-xs"><Link href="/settings?tab=security" className="font-semibold text-[#a895ff] hover:text-white">Open security settings to manage MFA, sessions and recovery codes →</Link></p>
          </div>
        ) : null}
      </section>
    </div>
  );
}

function PlatformConfigPanel() {
  const query = useAdminResource("governancePlatformConfig");

  const grouped = useMemo(() => {
    const out = new Map<string, NonNullable<typeof query.data>["facts"]>();
    for (const fact of query.data?.facts ?? []) {
      const list = out.get(fact.group) ?? [];
      list.push(fact);
      out.set(fact.group, list);
    }
    return Array.from(out.entries());
  }, [query.data]);

  return (
    <div className="space-y-4">
      <div className="nx-panel flex flex-wrap items-start justify-between gap-3 border-sky-400/20 bg-sky-400/[0.04] p-4 text-xs text-slate-300">
        <div className="flex items-start gap-2.5">
          <Lock size={15} className="mt-0.5 shrink-0 text-sky-300" aria-hidden="true" />
          <div>
            <p className="font-semibold text-slate-100">Server-controlled configuration</p>
            <p className="mt-1 max-w-3xl text-slate-400">{query.data?.note ?? "Server-owned configuration is read-only in the dashboard. Change values in the deployment environment and redeploy; secrets are never returned."}</p>
          </div>
        </div>
        <button type="button" onClick={() => void query.refetch()} disabled={query.isFetching} className="focus-ring inline-flex items-center gap-1.5 rounded-lg border border-white/10 bg-white/[0.04] px-3 py-1.5 text-xs text-slate-200 hover:bg-white/10 disabled:opacity-50">
          <RefreshCw size={12} className={query.isFetching ? "animate-spin" : ""} aria-hidden="true" />
          Refresh
        </button>
      </div>

      {query.isLoading ? (
        <div className="nx-panel p-4"><ResourceState state="loading" message="Reading server configuration facts…" /></div>
      ) : query.isError ? (
        <div className="nx-panel p-4">
          <ResourceState
            state="error"
            message={query.error instanceof Error ? query.error.message : "Platform configuration could not be loaded."}
            action={<button type="button" onClick={() => void query.refetch()} className="focus-ring rounded-lg border border-white/10 px-3 py-1.5 text-xs text-slate-200">Retry</button>}
          />
        </div>
      ) : (
        <>
          <p className="text-[11px] text-slate-500">Read at {query.data?.generated_at ? formatDateTime(query.data.generated_at) : "now"} · editable here: no</p>
          <div className="grid gap-4 md:grid-cols-2">
            {grouped.map(([group, facts]) => (
              <section key={group} className="nx-panel p-5" aria-label={`${group} configuration`}>
                <h2 className="text-xs font-bold uppercase tracking-[0.14em] text-[#c9beff]">{group}</h2>
                <dl className="mt-3 divide-y divide-white/[0.06] text-xs">
                  {facts.map((fact) => (
                    <div key={fact.key} className="flex items-center justify-between gap-3 py-2.5">
                      <dt className="text-slate-300">{fact.label}</dt>
                      <dd className="flex items-center gap-2">
                        {fact.kind === "bool" ? (
                          <StatusBadge tone={fact.value === true ? "success" : "neutral"}>{fact.value === true ? "Enabled" : "Disabled"}</StatusBadge>
                        ) : (
                          <span className="font-mono text-slate-100">{String(fact.value)}</span>
                        )}
                      </dd>
                    </div>
                  ))}
                </dl>
              </section>
            ))}
          </div>
        </>
      )}
    </div>
  );
}

const NOTIFICATION_LABELS: Record<keyof NotificationPrefsOut["preferences"], { label: string; help: string }> = {
  order_sms: { label: "Order & escrow SMS", help: "Transactional SMS about your own orders and escrow milestones." },
  message_reminder_sms: { label: "Unread message reminder SMS", help: "Occasional SMS reminder when a buyer or seller message goes unanswered." },
  browser_push: { label: "Browser push notifications", help: "Push alerts to your subscribed browsers. Turning this off revokes your active browser push subscriptions." },
  marketing_sms: { label: "Marketing SMS (offers & promotions)", help: "Explicit opt-in only. Off by default and never enabled without your consent." },
  marketing_email: { label: "Marketing email (offers & promotions)", help: "Explicit opt-in only. Off by default and never enabled without your consent." },
  announcement_email: { label: "Product & announcement emails", help: "Non-promotional platform announcements by email." },
};

function NotificationPreferencesPanel() {
  const queryClient = useQueryClient();
  const query = useAdminResource("governanceNotificationPrefs");
  const [pendingKey, setPendingKey] = useState<string | null>(null);
  const [notice, setNotice] = useState<{ tone: "success" | "danger"; text: string } | null>(null);

  async function toggle(key: keyof NotificationPrefsOut["preferences"], nextValue: boolean) {
    setPendingKey(key);
    setNotice(null);
    try {
      const raw = await governanceRequest("admin/governance/notification-preferences", { [key]: nextValue });
      const parsed = NotificationPrefsOutSchema.parse(raw);
      queryClient.setQueryData(["broka-admin", "governanceNotificationPrefs", ""], parsed);
      setNotice({ tone: "success", text: `${NOTIFICATION_LABELS[key].label} ${nextValue ? "enabled" : "disabled"} and recorded as a consent event.` });
    } catch (error) {
      setNotice({ tone: "danger", text: error instanceof Error ? error.message : "Could not update notification preference." });
    } finally {
      setPendingKey(null);
    }
  }

  if (query.isLoading) {
    return <div className="nx-panel p-5"><ResourceState state="loading" message="Loading your notification consent settings…" /></div>;
  }
  if (query.isError || !query.data) {
    return (
      <div className="nx-panel p-5">
        <ResourceState
          state="error"
          message={query.error instanceof Error ? query.error.message : "Notification preferences are unavailable on this backend."}
          action={<button type="button" onClick={() => void query.refetch()} className="focus-ring rounded-lg border border-white/10 px-3 py-1.5 text-xs text-slate-200">Retry</button>}
        />
      </div>
    );
  }

  const data = query.data;
  return (
    <div className="grid gap-5 lg:grid-cols-3">
      <section className="nx-panel space-y-4 p-5 lg:col-span-2" aria-label="Your notification preferences">
        <div className="flex items-center justify-between gap-2">
          <h2 className="text-sm font-semibold text-white">Your consent &amp; delivery choices</h2>
          <StatusBadge tone="neutral">Applies to your admin account</StatusBadge>
        </div>
        <p className="text-xs text-slate-400">These are your personal settings as a BROKA user, not user-wide consent overrides. Marketing preferences default to off until explicitly enabled.</p>
        {notice ? (
          <p role={notice.tone === "danger" ? "alert" : "status"} className={cn("rounded-lg border px-3 py-2 text-xs", notice.tone === "success" ? "border-emerald-400/25 bg-emerald-400/10 text-emerald-200" : "border-rose-400/25 bg-rose-400/10 text-rose-200")}>
            {notice.text}
          </p>
        ) : null}
        <ul className="divide-y divide-white/[0.06]">
          {(Object.keys(NOTIFICATION_LABELS) as Array<keyof NotificationPrefsOut["preferences"]>).map((key) => {
            const entry = data.preferences[key];
            const meta = NOTIFICATION_LABELS[key];
            const busy = pendingKey === key;
            return (
              <li key={key} className="flex flex-wrap items-center justify-between gap-3 py-3.5 text-xs">
                <div className="min-w-0 flex-1 basis-64">
                  <p className="font-semibold text-slate-100">{meta.label}</p>
                  <p className="mt-0.5 text-slate-400">{meta.help}</p>
                  <p className="mt-1 text-[10px] text-slate-500">
                    Category: {entry.category} · {entry.chosen ? "Set by your explicit choice" : "Using platform default"} · Currently {entry.enabled ? "on" : "off"}
                  </p>
                </div>
                <button
                  type="button"
                  role="switch"
                  aria-checked={entry.enabled}
                  aria-label={meta.label}
                  disabled={busy}
                  onClick={() => void toggle(key, !entry.enabled)}
                  className={cn(
                    "focus-ring inline-flex min-w-[92px] items-center justify-center gap-1.5 rounded-full border px-3 py-1.5 text-xs font-semibold transition disabled:opacity-50",
                    entry.enabled ? "border-emerald-400/40 bg-emerald-400/15 text-emerald-100" : "border-white/15 bg-white/[0.04] text-slate-300",
                  )}
                >
                  {busy ? "Saving…" : entry.enabled ? "On" : "Off"}
                </button>
              </li>
            );
          })}
        </ul>
      </section>

      <section className="nx-panel space-y-4 p-5" aria-label="Browser push subscriptions">
        <h2 className="text-sm font-semibold text-white">Browser push registrations</h2>
        <div className="flex items-center gap-2 text-xs">
          <StatusBadge tone={data.web_push.available ? "success" : "warning"}>{data.web_push.available ? "Web Push available" : "Web Push not configured"}</StatusBadge>
        </div>
        <p className="text-xs text-slate-400">Only non-sensitive device labels and timestamps are shown; push endpoints and encryption keys stay on the server.</p>
        {data.browsers.length === 0 ? (
          <p className="rounded-lg border border-white/[0.08] bg-white/[0.02] p-3 text-xs text-slate-400">No active browser push subscriptions for your account.</p>
        ) : (
          <ul className="space-y-2 text-xs">
            {data.browsers.map((b) => (
              <li key={b.id} className="rounded-lg border border-white/[0.08] bg-white/[0.02] p-3">
                <p className="flex items-center gap-1.5 font-semibold text-slate-100">
                  <CheckCircle2 size={13} className="text-emerald-300" aria-hidden="true" />
                  {b.label}
                  {b.this_session ? <span className="rounded bg-[#8b75ff]/25 px-1.5 py-0.5 text-[10px] text-[#ded8ff]">This session</span> : null}
                </p>
                <p className="mt-1 text-[11px] text-slate-400">Subscribed: {b.created_at ? formatDateTime(b.created_at) : "Unknown"}</p>
                <p className="text-[11px] text-slate-400">Last push sent: {b.last_notified_at ? formatDateTime(b.last_notified_at) : "Never"}</p>
              </li>
            ))}
          </ul>
        )}
      </section>
    </div>
  );
}
