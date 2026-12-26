"use client";

import { AlertTriangle, CircleDashed, FlaskConical, Mail, Megaphone, MessageSquareText, Tag, Users, UserSearch } from "lucide-react";
import { useEffect, useMemo, useRef, useState } from "react";

import { BroadcastProgress } from "@/components/notifications/broadcast-progress";
import { ConfirmSendDialog, type SendSummaryFacts } from "@/components/notifications/confirm-send-dialog";
import { MessageEditor } from "@/components/notifications/message-editor";
import { RecipientPicker } from "@/components/notifications/recipient-picker";
import { SendSummary, estimateCost } from "@/components/notifications/send-summary";
import { ChoiceCard, Notice, Section, inputClass, secondaryButton } from "@/components/notifications/ui";
import { Segmented } from "@/components/intelligence/visuals";
import { AdminRequestError } from "@/hooks/use-admin-resource";
import { useAudiencePreview, useInvalidateNotifications } from "@/hooks/use-notifications";
import { mayHaveBeenSent } from "@/hooks/use-send-admin-email";
import {
  EmailBroadcastInSchema,
  NOTIFICATION_ERROR_CODES,
  SmsBroadcastInSchema,
  type NotificationAudience,
  type NotificationBroadcast,
  type NotificationChannel,
  type NotificationConfig,
  type NotificationPurpose,
  type NotificationSender,
  type NotificationTestOut,
  type Recipient,
} from "@/lib/api/notification-schemas";
import { lookupRecipients, sendEmailNotification, sendSmsNotification, sendTestNotification } from "@/lib/api/notifications";
import { IdempotencyKeyLedger, operationFingerprint, SingleFlight } from "@/lib/communications/idempotency";
import { DOMAIN_META, PURPOSE_META, formatKenyaTime } from "@/lib/notifications/format";
import { analyseSms } from "@/lib/notifications/sms";

export type ComposerDraft = {
  channel: NotificationChannel;
  purpose: NotificationPurpose;
  subject: string;
  body: string;
  sender: string | null;
  contacts: string[] | null;
};

type Props = {
  config: NotificationConfig | undefined;
  senders: NotificationSender[];
  draft: ComposerDraft | null;
  onDraftUsed: () => void;
  onOpenBroadcast: (id: string) => void;
  onManageSenders: () => void;
  initialChannel?: NotificationChannel;
};

// A refusal the backend names (not configured, nobody reachable, a bad
// field) queued nothing; anything else may have.
const REFUSALS: ReadonlySet<string> = new Set(NOTIFICATION_ERROR_CODES.filter((code) => code !== "idempotency_conflict"));

function mayHaveQueued(error: AdminRequestError): boolean {
  if (error.code && REFUSALS.has(error.code)) return false;
  return mayHaveBeenSent(error);
}

function localInputValue(date: Date): string {
  const pad = (value: number) => String(value).padStart(2, "0");
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}T${pad(date.getHours())}:${pad(date.getMinutes())}`;
}

export function Composer({ config, senders, draft, onDraftUsed, onOpenBroadcast, onManageSenders, initialChannel }: Props) {
  const [channel, setChannel] = useState<NotificationChannel>(initialChannel ?? "sms");
  const [purpose, setPurpose] = useState<NotificationPurpose>("announcement");
  const [mode, setMode] = useState<"all" | "selected">("all");
  const [picked, setPicked] = useState<Recipient[]>([]);
  const [includeUnverified, setIncludeUnverified] = useState(false);
  const [sender, setSender] = useState("");
  const [subject, setSubject] = useState("");
  const [body, setBody] = useState("");
  const [when, setWhen] = useState<"now" | "later">("now");
  const [scheduledLocal, setScheduledLocal] = useState("");
  const [urgent, setUrgent] = useState(false);
  const [confirmOpen, setConfirmOpen] = useState(false);
  const [sending, setSending] = useState(false);
  const [sendError, setSendError] = useState<string | null>(null);
  const [sent, setSent] = useState<NotificationBroadcast | null>(null);
  const [testBusy, setTestBusy] = useState(false);
  const [testResult, setTestResult] = useState<{ ok: boolean; text: string } | null>(null);
  const ledger = useRef(new IdempotencyKeyLedger());
  const flight = useRef(new SingleFlight());
  const invalidate = useInvalidateNotifications();

  // A duplicated broadcast arrives as a draft: its channel, purpose, words
  // and sender, and the people it was for when it was a pick.
  useEffect(() => {
    if (!draft) return;
    setSent(null);
    setChannel(draft.channel);
    setPurpose(draft.purpose);
    setSubject(draft.subject);
    setBody(draft.body);
    setSender(draft.sender ?? "");
    setWhen("now");
    setUrgent(false);
    setIncludeUnverified(false);
    if (draft.contacts?.length) {
      setMode("selected");
      setPicked([]);
      lookupRecipients({ channel: draft.channel, purpose: draft.purpose, contacts: draft.contacts })
        .then((response) => setPicked(response.items))
        .catch(() => undefined);
    } else {
      setMode("all");
      setPicked([]);
    }
    onDraftUsed();
  }, [draft, onDraftUsed]);

  const activeSenders = senders;
  useEffect(() => {
    if (channel !== "email") return;
    if (sender && activeSenders.some((item) => item.email === sender)) return;
    const fallback = activeSenders.find((item) => item.is_default) ?? activeSenders[0];
    if (fallback) setSender(fallback.email);
  }, [activeSenders, channel, sender]);
  const chosenSender = activeSenders.find((item) => item.email === sender) ?? null;

  const widen = channel === "sms" && purpose === "announcement" && includeUnverified;
  const audience = useMemo<NotificationAudience | null>(() => {
    if (mode === "all") return widen ? { kind: "all", include_unverified: true } : { kind: "all" };
    if (!picked.length) return null;
    const contacts = picked.map((person) => person.key);
    return widen ? { kind: "selected", contacts, include_unverified: true } : { kind: "selected", contacts };
  }, [mode, picked, widen]);
  const preview = useAudiencePreview(channel, purpose, audience);
  const previewKey = audience ? JSON.stringify({ channel, purpose, audience }) : "";
  const previewCurrent = Boolean(preview.data && preview.key === previewKey && !preview.loading);

  const smsAnalysis = channel === "sms" && config
    ? analyseSms(body, { marketing: purpose === "marketing", optOutLine: config.sms.opt_out_line, gsm7Only: config.sms.gsm7_only })
    : null;

  const scheduledFor = useMemo(() => {
    if (when !== "later" || !scheduledLocal) return null;
    const date = new Date(scheduledLocal);
    return Number.isNaN(date.getTime()) ? null : date.toISOString();
  }, [scheduledLocal, when]);
  const scheduleError = useMemo(() => {
    if (when !== "later") return null;
    if (!scheduledFor) return "Choose the date and time to send.";
    const start = new Date(scheduledFor).getTime();
    if (start < Date.now() + 60_000) return "Choose a time at least a few minutes from now.";
    const maxDays = config?.max_schedule_days ?? 30;
    if (start > Date.now() + maxDays * 86_400_000) return `Schedule at most ${maxDays} days ahead.`;
    return null;
  }, [config?.max_schedule_days, scheduledFor, when]);

  const respectQuietHours = !(channel === "sms" && purpose === "announcement" && urgent);
  const input = channel === "sms"
    ? {
      message: body.trim(), audience: audience ?? { kind: "all" as const }, purpose,
      ...(scheduledFor && !scheduleError ? { scheduled_for: scheduledFor } : {}),
      ...(respectQuietHours ? {} : { respect_quiet_hours: false }),
    }
    : {
      subject: subject.trim(), message: body.trim(), audience: audience ?? { kind: "all" as const }, purpose,
      ...(sender ? { sender } : {}),
      ...(scheduledFor && !scheduleError ? { scheduled_for: scheduledFor } : {}),
    };
  const parsed = channel === "sms" ? SmsBroadcastInSchema.safeParse(input) : EmailBroadcastInSchema.safeParse(input);
  const firstIssue = parsed.success ? null : parsed.error.issues[0]?.message ?? "Check the message.";

  const channelBlocked = !config
    ? "Loading what this server can send…"
    : channel === "sms"
      ? (config.sms.configured ? null : "SMS sending is not configured on this server.")
      : !config.email.configured
        ? "Email sending is not configured on this server: it needs the email provider key and BROKA_ADMIN_EMAIL_FROM."
        : !config.email.unsubscribe_ready
          ? "Email broadcasts are off until PUBLIC_API_BASE_URL is set: every email must carry a working unsubscribe link."
          : null;

  const blockers: string[] = [];
  if (channelBlocked) blockers.push(channelBlocked);
  if (!audience) blockers.push("Pick at least one person.");
  if (firstIssue && (body.trim() || subject.trim())) blockers.push(firstIssue);
  if (!body.trim()) blockers.push(channel === "sms" ? "Write the text message." : "Write the email.");
  if (channel === "email" && !subject.trim()) blockers.push("Add a subject.");
  if (channel === "email" && !chosenSender) blockers.push("Choose a sender.");
  if (smsAnalysis && body.trim() && !smsAnalysis.sentText.trim()) blockers.push("Nothing in this message can be sent by SMS.");
  if (scheduleError) blockers.push(scheduleError);
  if (preview.data && previewCurrent && preview.data.count === 0) blockers.push("Nobody in this audience can be reached.");
  if (preview.data && previewCurrent && !preview.data.allowed && preview.data.count > preview.data.max_audience) blockers.push("This audience is over the limit for one broadcast.");
  const ready = blockers.length === 0 && parsed.success && previewCurrent && Boolean(preview.data?.count);

  function resetResults() {
    setSendError(null);
    setTestResult(null);
  }

  function changeChannel(next: NotificationChannel) {
    setChannel(next);
    setIncludeUnverified(false);
    setUrgent(false);
    resetResults();
  }

  function changePurpose(next: NotificationPurpose) {
    setPurpose(next);
    if (next === "marketing") {
      setIncludeUnverified(false);
      setUrgent(false);
    }
    resetResults();
  }

  async function runTest() {
    if (testBusy) return;
    setTestBusy(true);
    setTestResult(null);
    try {
      const result: NotificationTestOut = await sendTestNotification(channel === "sms"
        ? { channel, purpose, message: body.trim() }
        : { channel, purpose, message: body.trim(), subject: subject.trim(), ...(sender ? { sender } : {}) });
      setTestResult(result.ok
        ? { ok: true, text: `Test ${result.simulated ? "logged (this server only simulates texts)" : "sent"} to ${result.to}.` }
        : { ok: false, text: `The provider did not accept the test (${result.failure ?? "unknown reason"}).` });
    } catch (error) {
      setTestResult({ ok: false, text: error instanceof Error ? error.message : "The test could not be sent." });
    } finally {
      setTestBusy(false);
    }
  }

  async function confirmSend() {
    if (!parsed.success || !ready || sending || !flight.current.tryBegin()) return;
    setSending(true);
    setSendError(null);
    const key = ledger.current.keyFor(operationFingerprint(`notification-${channel}`, parsed.data));
    try {
      const result = channel === "sms"
        ? await sendSmsNotification(SmsBroadcastInSchema.parse(parsed.data), key)
        : await sendEmailNotification(EmailBroadcastInSchema.parse(parsed.data), key);
      ledger.current.reset();
      setConfirmOpen(false);
      setSent(result);
      void invalidate();
    } catch (error) {
      const failure = error instanceof AdminRequestError ? error : new AdminRequestError(error instanceof Error ? error.message : "The broadcast could not be queued.", 0);
      // A failure that may have queued it keeps its key: sending again is
      // then answered with the first broadcast, never a second one.
      if (mayHaveQueued(failure)) {
        setSendError(`${failure.message} It may already be queued: check History before changing anything. Sending again with the same details is safe.`);
      } else {
        ledger.current.reset();
        setSendError(failure.message);
      }
    } finally {
      flight.current.end();
      setSending(false);
    }
  }

  function writeAnother() {
    setSent(null);
    setBody("");
    setSubject("");
    setPicked([]);
    setMode("all");
    setWhen("now");
    setScheduledLocal("");
    setUrgent(false);
    setIncludeUnverified(false);
    resetResults();
  }

  if (sent) {
    return <BroadcastProgress initial={sent} onOpen={onOpenBroadcast} onWriteAnother={writeAnother} />;
  }

  const facts: SendSummaryFacts | null = preview.data ? {
    channel, purpose, reach: preview.data.count,
    audienceLabel: mode === "all" ? "all eligible users" : `${picked.length} picked`,
    sender: channel === "email" ? chosenSender?.from_header ?? null : null,
    subject: channel === "email" ? subject.trim() : null,
    message: channel === "sms" ? smsAnalysis?.sentText ?? body.trim() : body.trim(),
    scheduledFor: when === "later" ? scheduledFor : null,
    cost: channel === "sms" ? estimateCost(preview.data, smsAnalysis?.segments ?? null) : null,
    perMinute: preview.data.send_rate_per_minute,
    urgent: !respectQuietHours,
  } : null;

  const marketingNote = purpose === "marketing"
    ? channel === "sms"
      ? "Only people who turned on “Offers and news from BROKA” get it, and it ends with how to stop them."
      : "Only people who turned on offers by email get it. Each email has a one-click unsubscribe."
    : null;

  return (
    <div className="grid gap-5 lg:grid-cols-[minmax(0,1fr)_minmax(18rem,22rem)]">
      <form className="nx-panel space-y-7 p-4 sm:p-6" aria-label="Compose a broadcast" noValidate onSubmit={(event) => { event.preventDefault(); if (ready) setConfirmOpen(true); }}>
        <Section step={1} title="Channel and purpose" description="The purpose decides who may receive it.">
          <div className="space-y-3">
            <Segmented
              label="Channel"
              value={channel}
              onChange={(value) => changeChannel(value as NotificationChannel)}
              options={[{ value: "sms", label: "SMS" }, { value: "email", label: "Email" }]}
            />
            <div className="grid gap-2 sm:grid-cols-2" role="radiogroup" aria-label="Purpose">
              {(["announcement", "marketing"] as const).map((value) => (
                <ChoiceCard key={value} name="purpose" value={value} checked={purpose === value} onChange={(next) => changePurpose(next as NotificationPurpose)}
                  title={PURPOSE_META[value].label} detail={PURPOSE_META[value].detail}
                  icon={value === "announcement" ? <Megaphone size={16} /> : <Tag size={16} />} />
              ))}
            </div>
            {marketingNote ? <p className="text-xs text-slate-400">{marketingNote}</p> : null}
            {channelBlocked && config ? <Notice tone="warning" icon={<AlertTriangle size={14} />}>{channelBlocked}</Notice> : null}
            {channel === "sms" && config?.sms.simulated ? (
              <Notice tone="info">This server has no SMS provider: texts are logged, not sent.</Notice>
            ) : null}
          </div>
        </Section>

        <Section step={2} title="Who receives it" description="Everyone eligible, or people you pick by name, phone number or email.">
          <div className="space-y-3">
            <div className="grid gap-2 sm:grid-cols-2" role="radiogroup" aria-label="Audience">
              <ChoiceCard name="audience" value="all" checked={mode === "all"} onChange={() => setMode("all")}
                title="All eligible users" detail="Every account that can be reached on this channel." icon={<Users size={16} />} />
              <ChoiceCard name="audience" value="selected" checked={mode === "selected"} onChange={() => setMode("selected")}
                title="Pick people" detail="Search or paste phone numbers and emails." icon={<UserSearch size={16} />} />
            </div>
            {mode === "selected" ? (
              <RecipientPicker channel={channel} purpose={purpose} includeUnverified={widen} selected={picked} onChange={setPicked} />
            ) : null}
          </div>
        </Section>

        {channel === "email" ? (
          <Section step={3} title="Sender" description="Replies go to the sender's address." aside={(
            <button type="button" onClick={onManageSenders} className="focus-ring text-xs font-semibold text-[#a895ff] hover:text-white">Manage senders</button>
          )}>
            <label className="block text-xs font-semibold text-slate-200">
              From
              <select value={sender} onChange={(event) => setSender(event.target.value)} className={inputClass} disabled={!activeSenders.length} aria-label="Sender">
                {!activeSenders.length ? <option value="">No verified sender</option> : null}
                {activeSenders.map((item) => (
                  <option key={item.id} value={item.email}>{item.from_header}{item.is_default ? " (default)" : ""}</option>
                ))}
              </select>
            </label>
            {chosenSender && chosenSender.domain_status !== "verified" ? (
              <p className={`mt-2 text-xs ${chosenSender.domain_status === "unknown" ? "text-slate-400" : "text-amber-200"}`}>
                {DOMAIN_META[chosenSender.domain_status].help}
              </p>
            ) : null}
          </Section>
        ) : null}

        <Section step={channel === "email" ? 4 : 3} title="Message">
          <MessageEditor
            channel={channel}
            purpose={purpose}
            subject={subject}
            body={body}
            onSubject={(value) => { setSubject(value); resetResults(); }}
            onBody={(value) => { setBody(value); resetResults(); }}
            optOutLine={config?.sms.opt_out_line ?? ""}
            gsm7Only={config?.sms.gsm7_only ?? true}
            fromHeader={chosenSender?.from_header ?? null}
          />
        </Section>

        <Section step={channel === "email" ? 5 : 4} title="When">
          <div className="space-y-3">
            <div className="grid gap-2 sm:grid-cols-2" role="radiogroup" aria-label="When to send">
              <ChoiceCard name="when" value="now" checked={when === "now"} onChange={() => setWhen("now")} title="Send now" />
              <ChoiceCard name="when" value="later" checked={when === "later"} onChange={() => {
                setWhen("later");
                if (!scheduledLocal) {
                  const next = new Date(Date.now() + 60 * 60_000);
                  next.setMinutes(0, 0, 0);
                  setScheduledLocal(localInputValue(next));
                }
              }} title="Schedule" detail={`Up to ${config?.max_schedule_days ?? 30} days ahead.`} />
            </div>
            {when === "later" ? (
              <label className="block text-xs font-semibold text-slate-200">
                Start at (your local time)
                <input type="datetime-local" value={scheduledLocal} onChange={(event) => setScheduledLocal(event.target.value)}
                  className={inputClass} aria-label="Start at" min={localInputValue(new Date(Date.now() + 5 * 60_000))} />
                {scheduledFor && !scheduleError ? <span className="mt-1 block text-[11px] font-normal text-slate-400">{formatKenyaTime(scheduledFor)}. {mode === "all" ? "Everyone eligible at that time receives it." : ""}</span> : null}
              </label>
            ) : null}
            {channel === "sms" && purpose === "announcement" ? (
              <label className="flex items-start gap-2 text-xs text-slate-300">
                <input type="checkbox" className="mt-0.5" checked={urgent} onChange={(event) => setUrgent(event.target.checked)} />
                <span>Urgent: send even between 21:00 and 07:00 Kenya time.<span className="block text-slate-500">For outages and security notices only. Promotions always wait for the morning.</span></span>
              </label>
            ) : null}
          </div>
        </Section>
      </form>

      <SendSummary
        channel={channel}
        purpose={purpose}
        preview={preview.data}
        loading={preview.loading}
        error={preview.error}
        waitingForPick={!audience}
        segments={smsAnalysis?.segments ?? null}
        includeUnverified={includeUnverified}
        onIncludeUnverified={channel === "sms" && purpose === "announcement" ? setIncludeUnverified : undefined}
        onRefresh={preview.refresh}
        startsAt={when === "later" && !scheduleError ? scheduledFor : null}
        respectQuietHours={respectQuietHours}
        footer={(
          <>
            {blockers.length && (body.trim() || mode === "selected") ? (
              <ul className="space-y-1 text-[11px] text-slate-400" aria-label="Still needed">
                {blockers.slice(0, 3).map((item) => <li key={item}>• {item}</li>)}
              </ul>
            ) : null}
            <button type="button" className={`${secondaryButton} w-full`} onClick={runTest}
              disabled={testBusy || !body.trim() || (channel === "email" && (!subject.trim() || !chosenSender)) || Boolean(channelBlocked)}>
              {testBusy ? <CircleDashed size={13} className="animate-spin" aria-hidden="true" /> : <FlaskConical size={13} aria-hidden="true" />}
              Send me a test
            </button>
            {testResult ? <p role="status" className={`text-[11px] ${testResult.ok ? "text-emerald-300" : "text-rose-300"}`}>{testResult.text}</p> : null}
            <button type="button" className="focus-ring deck-button glint w-full justify-center px-4 py-2.5 text-xs disabled:cursor-not-allowed disabled:opacity-50"
              disabled={!ready} onClick={() => { setSendError(null); setConfirmOpen(true); }}>
              {channel === "sms" ? <MessageSquareText size={14} aria-hidden="true" /> : <Mail size={14} aria-hidden="true" />}
              Review and {when === "later" ? "schedule" : "send"}
            </button>
            {sendError && !confirmOpen ? <p role="alert" className="text-[11px] text-rose-300">{sendError}</p> : null}
          </>
        )}
      />

      {/* Phones: the summary sits below the whole form, so the count and the
          send button also ride along at the bottom of the screen. */}
      <div className="sticky bottom-[76px] z-20 flex items-center justify-between gap-3 rounded-xl border border-white/10 bg-[#0b0e1c]/95 px-3 py-2 shadow-2xl backdrop-blur lg:hidden">
        <p className="text-xs text-slate-300">
          {audience && preview.data ? <><strong className="font-mono text-white">{preview.data.count.toLocaleString("en-KE")}</strong> {channel === "sms" ? "by SMS" : "by email"}</> : "Pick who receives it"}
        </p>
        <button type="button" className="focus-ring deck-button glint px-3 py-2 text-xs disabled:cursor-not-allowed disabled:opacity-50"
          disabled={!ready} onClick={() => { setSendError(null); setConfirmOpen(true); }}>
          Review and {when === "later" ? "schedule" : "send"}
        </button>
      </div>

      <ConfirmSendDialog open={confirmOpen} facts={facts} busy={sending} error={sendError}
        onCancel={() => { if (!sending) setConfirmOpen(false); }} onConfirm={confirmSend} />
    </div>
  );
}
