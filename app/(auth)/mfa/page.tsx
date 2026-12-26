import { redirect } from "next/navigation";

import { MfaGate } from "@/components/auth/mfa-gate";
import { getAdminSecurityStatus, requireAdminSession } from "@/lib/auth/session";

export const dynamic = "force-dynamic";

export default async function MfaPage() {
  const admin = await requireAdminSession();
  const status = await getAdminSecurityStatus();
  // A backend without the governance module has no MFA gate to satisfy.
  if (!status) redirect("/");
  if (status.mfa_status === "verified") redirect("/");
  return <MfaGate status={status} displayName={admin.displayName} />;
}
