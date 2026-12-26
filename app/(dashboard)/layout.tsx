import { redirect } from "next/navigation";

import { AdminShell } from "@/components/layout/admin-shell";
import { getAdminSecurityStatus, getAdminUiPreferences, requireAdminSession } from "@/lib/auth/session";
import { isApiConfigured } from "@/lib/api/client";

export default async function DashboardLayout({ children }: { children: React.ReactNode }) {
  const admin = await requireAdminSession();
  // Mandatory MFA: the API refuses every /admin route outside /admin/auth/*
  // until this session has completed a TOTP challenge (or enrollment). Send
  // the administrator to the gate rather than rendering workspaces whose
  // every query would fail with 403.
  const [security, uiPreferences] = await Promise.all([getAdminSecurityStatus(), getAdminUiPreferences()]);
  if (security && security.mfa_status !== "verified") redirect("/mfa");
  return (
    <AdminShell
      admin={admin}
      apiConfigured={isApiConfigured()}
      permissions={security ? security.permissions : null}
      initialPreferences={uiPreferences ?? undefined}
    >
      {children}
    </AdminShell>
  );
}
