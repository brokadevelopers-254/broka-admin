import type { Metadata } from "next";

import { NotificationsWorkspace } from "@/components/notifications/notifications-workspace";

export const metadata: Metadata = { title: "Notifications" };

export default async function NotificationsPage({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const sp = await searchParams;
  const tab = typeof sp.tab === "string" ? sp.tab : "compose";
  const channel = sp.channel === "email" ? "email" : "sms";
  return <NotificationsWorkspace key={`${tab}|${channel}`} initialTab={tab} initialChannel={channel} />;
}
