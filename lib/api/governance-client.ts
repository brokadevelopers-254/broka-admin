"use client";

import { isMfaChallengeCode } from "@/lib/api/governance-schemas";

export class GovernanceRequestError extends Error {
  constructor(
    message: string,
    public readonly status: number,
    public readonly code?: string,
  ) {
    super(message);
    this.name = "GovernanceRequestError";
  }
}

/**
 * Same-origin call to an allowlisted governance/MFA mutation through the
 * dashboard proxy. The proxy enforces the CSRF origin check, the request
 * contract and the idempotency key; this helper only adds the key and turns a
 * non-2xx body into a typed error.
 *
 * A session that has lost its MFA challenge is sent to the gate once, because
 * every retry would fail the same way.
 */
export async function governanceRequest<T>(
  path: string,
  body: unknown,
  options: { method?: "POST"; idempotencyKey?: string } = {},
): Promise<T> {
  const headers: Record<string, string> = { "Content-Type": "application/json" };
  if (options.idempotencyKey) headers["X-Idempotency-Key"] = options.idempotencyKey;
  const response = await fetch(`/api/broka/${path}`, {
    method: options.method ?? "POST",
    headers,
    credentials: "same-origin",
    cache: "no-store",
    body: JSON.stringify(body ?? {}),
  });
  const payload = (await response.json().catch(() => ({}))) as { message?: string; code?: string };
  if (!response.ok) {
    const code = typeof payload.code === "string" ? payload.code : undefined;
    if (isMfaChallengeCode(code) && typeof window !== "undefined" && window.location.pathname !== "/mfa") {
      window.location.assign("/mfa");
    }
    throw new GovernanceRequestError(
      payload.message ?? "The request could not be completed.",
      response.status,
      code,
    );
  }
  return payload as T;
}

/** True when a failed action needs a fresh step-up authentication before retry. */
export function needsReauth(error: unknown): boolean {
  return error instanceof GovernanceRequestError && error.code === "REAUTH_REQUIRED";
}

export function isApprovalPending(payload: unknown): payload is { approval_required: true; approval: { id: string } } {
  return Boolean(payload && typeof payload === "object" && (payload as { approval_required?: unknown }).approval_required === true);
}
