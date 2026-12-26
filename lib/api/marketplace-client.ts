"use client";

import { isMfaChallengeCode } from "@/lib/api/governance-schemas";

export class MarketplaceRequestError extends Error {
  constructor(
    message: string,
    public readonly status: number,
    public readonly code?: string,
  ) {
    super(message);
    this.name = "MarketplaceRequestError";
  }
}

/** Same-origin call to an allowlisted marketplace/escrow mutation through the proxy. */
export async function marketplaceRequest<T>(
  path: string,
  body: unknown,
  options: { method?: "POST" | "PATCH"; idempotencyKey?: string } = {},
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
    throw new MarketplaceRequestError(payload.message ?? "The request could not be completed.", response.status, code);
  }
  return payload as T;
}

export function isReauthError(error: unknown): boolean {
  return (
    (error instanceof MarketplaceRequestError || (error instanceof Error && "code" in error)) &&
    (error as { code?: string }).code === "REAUTH_REQUIRED"
  );
}

export function isApprovalPending(payload: unknown): payload is { approval_required: true; approval: { id: string } } {
  return Boolean(payload && typeof payload === "object" && (payload as { approval_required?: unknown }).approval_required === true);
}
