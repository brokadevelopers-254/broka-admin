import "server-only";

import { resolveBrokaApiUrl } from "@/lib/api/url";

export const ACCESS_COOKIE = "broka_admin_access";
export const REFRESH_COOKIE = "broka_admin_refresh";

export class BrokaApiError extends Error {
  constructor(
    message: string,
    public readonly status?: number,
    public readonly code:
      | "not-configured"
      | "network"
      | "unauthorized"
      | "forbidden"
      | "invalid"
      | "upstream"
      | "invalid-response" = "upstream",
    // The backend's own stable error code (for example REAUTH_REQUIRED or
    // MFA_REQUIRED) when it supplied one. Lets a route answer with the code
    // the dashboard acts on instead of a generic failure.
    public readonly apiCode?: string,
  ) {
    super(message);
    this.name = "BrokaApiError";
  }
}

function apiBaseUrl() {
  const value = resolveBrokaApiUrl(process.env.BROKA_API_URL);
  if (!value) {
    throw new BrokaApiError(
      "The BROKA API URL has not been configured for this deployment.",
      undefined,
      "not-configured",
    );
  }

  try {
    return new URL(value).toString().replace(/\/$/, "");
  } catch {
    throw new BrokaApiError(
      "The configured BROKA API URL is invalid.",
      undefined,
      "not-configured",
    );
  }
}

function apiTimeout() {
  const configured = Number(process.env.BROKA_API_TIMEOUT ?? "10000");
  return Number.isFinite(configured) && configured > 0 ? configured : 10000;
}

export function isApiConfigured() {
  return Boolean(resolveBrokaApiUrl(process.env.BROKA_API_URL));
}

export async function upstreamFetch(
  path: string,
  init: RequestInit = {},
  accessToken?: string,
): Promise<Response> {
  const headers = new Headers(init.headers);
  headers.set("Accept", "application/json");
  if (accessToken) headers.set("Authorization", `Bearer ${accessToken}`);

  try {
    return await fetch(`${apiBaseUrl()}${path}`, {
      ...init,
      headers,
      cache: "no-store",
      signal: AbortSignal.timeout(apiTimeout()),
    });
  } catch (error) {
    if (error instanceof BrokaApiError) throw error;
    throw new BrokaApiError(
      "The BROKA API could not be reached. Please retry shortly.",
      undefined,
      "network",
    );
  }
}

// Unbuffered SSE passthrough for GET /admin/alerts/stream. No timeout signal:
// the upstream stream is long-lived and the browser owns cancellation.
export async function upstreamStream(
  path: string,
  init: { headers?: Record<string, string>; signal?: AbortSignal } = {},
  accessToken?: string,
): Promise<Response> {
  const headers = new Headers(init.headers);
  headers.set("Accept", "text/event-stream");
  if (accessToken) headers.set("Authorization", `Bearer ${accessToken}`);
  try {
    return await fetch(`${apiBaseUrl()}${path}`, {
      headers,
      cache: "no-store",
      signal: init.signal,
    });
  } catch (error) {
    if (error instanceof BrokaApiError) throw error;
    throw new BrokaApiError(
      "The BROKA API could not be reached. Please retry shortly.",
      undefined,
      "network",
    );
  }
}

export async function parseUnknownJson(response: Response): Promise<unknown> {
  try {
    return await response.json();
  } catch {
    throw new BrokaApiError(
      "The BROKA API returned a response that could not be read safely.",
      response.status,
      "invalid-response",
    );
  }
}

export function publicErrorMessage(response: Response) {
  if (response.status === 401) return "Your session is no longer valid. Please sign in again.";
  if (response.status === 403) return "Your BROKA account is not authorized for this action.";
  if (response.status >= 500) return "The BROKA API is temporarily unavailable. Please retry shortly.";
  return "The BROKA API could not complete this request.";
}
