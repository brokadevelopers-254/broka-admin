import { SettingsWorkspace } from "@/components/settings/settings-workspace";
import { getAdminSecurityStatus, requireAdminSession } from "@/lib/auth/session";

export const dynamic = "force-dynamic";

export default async function SettingsPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const admin = await requireAdminSession();
  const [status, sp] = await Promise.all([getAdminSecurityStatus(), searchParams]);
  const pick = (key: string) => (typeof sp[key] === "string" && (sp[key] as string).length <= 64 ? (sp[key] as string) : "");
  const tab = pick("tab") || "preferences";
  const view = pick("view");
  return (
    <SettingsWorkspace
      key={`${tab}|${view}`}
      initialStatus={status}
      displayName={admin.displayName}
      initialTab={tab}
      initialView={view || undefined}
    />
  );
}
