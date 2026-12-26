"use client";

import { QueryCache, QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { useState } from "react";

import { AdminRequestError } from "@/hooks/use-admin-resource";
import { isMfaChallengeCode } from "@/lib/api/governance-schemas";

/**
 * When the API refuses a read because the session's MFA challenge has expired
 * (or enrollment is still required), every query on the page fails together.
 * Send the administrator to the gate once instead of painting a workspace full
 * of "not authorized" panels.
 */
function redirectToMfaGate(error: unknown) {
  if (typeof window === "undefined" || !(error instanceof AdminRequestError)) return;
  if (!isMfaChallengeCode(error.code)) return;
  if (window.location.pathname === "/mfa") return;
  window.location.assign("/mfa");
}

export function QueryProvider({ children }: { children: React.ReactNode }) {
  const [queryClient] = useState(
    () =>
      new QueryClient({
        queryCache: new QueryCache({ onError: redirectToMfaGate }),
        defaultOptions: {
          queries: {
            retry: 1,
            refetchOnWindowFocus: false,
            staleTime: 20_000,
          },
        },
      }),
  );

  return <QueryClientProvider client={queryClient}>{children}</QueryClientProvider>;
}
