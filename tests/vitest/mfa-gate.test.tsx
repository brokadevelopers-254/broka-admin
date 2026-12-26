import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

const replace = vi.fn();
const refresh = vi.fn();
vi.mock("next/navigation", () => ({ useRouter: () => ({ replace, refresh }) }));

import { MfaGate } from "@/components/auth/mfa-gate";
import type { AdminAuthStatus } from "@/lib/api/governance-schemas";

const baseStatus: AdminAuthStatus = {
  user_id: "usr_1",
  is_admin: true,
  mfa_enabled: true,
  mfa_verified: false,
  mfa_status: "challenge",
  roles: ["operations"],
  direct_permissions: [],
  permissions: ["can_view_analytics"],
  recovery_codes_remaining: 10,
  reauthenticated: false,
  reauth_expires_at: null,
  idle_timeout_seconds: 1800,
  reauth_window_seconds: 300,
  session_mfa_max_age_seconds: 43200,
  session_id: "sess_1",
  session_started_at: null,
  session_last_active_at: null,
  session_idle_expires_at: null,
  mfa_enrolled_at: "2026-12-01T09:00:00Z",
  bootstrap_needed: false,
  server_time: "2026-12-25T10:00:00Z",
};

function jsonResponse(body: unknown, status = 200) {
  return new Response(JSON.stringify(body), { status, headers: { "content-type": "application/json" } });
}

beforeEach(() => {
  vi.stubGlobal("fetch", vi.fn());
});

describe("MfaGate challenge", () => {
  it("verifies the session with a TOTP code and continues into the dashboard", async () => {
    const fetchMock = vi.fn(async () => jsonResponse({ ok: true, mfa_verified: true, recovery_codes_remaining: 10 }));
    vi.stubGlobal("fetch", fetchMock);
    render(<MfaGate status={baseStatus} displayName="Ada" />);
    expect(screen.getByRole("heading", { name: "Two-factor verification required" })).toBeInTheDocument();

    fireEvent.change(screen.getByPlaceholderText("6-digit code"), { target: { value: "123456" } });
    fireEvent.click(screen.getByRole("button", { name: /verify and continue/i }));

    await waitFor(() => expect(replace).toHaveBeenCalledWith("/"));
    expect(fetchMock).toHaveBeenCalledWith(
      "/api/broka/admin/auth/mfa/verify",
      expect.objectContaining({ method: "POST", credentials: "same-origin", body: JSON.stringify({ code: "123456" }) }),
    );
    expect(refresh).toHaveBeenCalled();
  });

  it("shows the API message and keeps the code field ready after a wrong code", async () => {
    const fetchMock = vi.fn(async () => jsonResponse({ code: "upstream_error", message: "Invalid or expired verification code." }, 400));
    vi.stubGlobal("fetch", fetchMock);
    render(<MfaGate status={baseStatus} displayName="Ada" />);

    fireEvent.change(screen.getByPlaceholderText("6-digit code"), { target: { value: "000000" } });
    fireEvent.click(screen.getByRole("button", { name: /verify and continue/i }));

    expect(await screen.findByRole("alert")).toHaveTextContent("Invalid or expired verification code.");
    expect(replace).not.toHaveBeenCalled();
  });

  it("lets the administrator switch to a recovery code", () => {
    render(<MfaGate status={baseStatus} displayName="Ada" />);
    fireEvent.click(screen.getByRole("button", { name: /use a recovery code/i }));
    expect(screen.getByPlaceholderText("One of your recovery codes")).toBeInTheDocument();
  });
});

describe("MfaGate enrollment", () => {
  const enrollStatus: AdminAuthStatus = { ...baseStatus, mfa_enabled: false, mfa_status: "enroll", recovery_codes_remaining: 0 };

  it("walks through password, setup key, code verification and one-time recovery codes", async () => {
    const fetchMock = vi
      .fn()
      .mockResolvedValueOnce(jsonResponse({ secret: "JBSWY3DPEHPK3PXP", otpauth_uri: "otpauth://totp/BROKA:ada", issuer: "BROKA Admin", digits: 6, period: 30 }))
      .mockResolvedValueOnce(jsonResponse({ ok: true, mfa_enabled: true, mfa_verified: true, recovery_codes: ["AAAA-BBBB", "CCCC-DDDD"], recovery_codes_remaining: 2 }));
    vi.stubGlobal("fetch", fetchMock);
    render(<MfaGate status={enrollStatus} displayName="Ada" />);

    fireEvent.change(screen.getByPlaceholderText("Your BROKA password"), { target: { value: "correct horse" } });
    fireEvent.click(screen.getByRole("button", { name: /^continue$/i }));

    expect(await screen.findByText("JBSWY3DPEHPK3PXP")).toBeInTheDocument();
    expect(fetchMock).toHaveBeenCalledWith(
      "/api/broka/admin/auth/mfa/enroll/start",
      expect.objectContaining({ body: JSON.stringify({ password: "correct horse" }) }),
    );

    fireEvent.change(screen.getByPlaceholderText("000000"), { target: { value: "654321" } });
    fireEvent.click(screen.getByRole("button", { name: /enable mfa/i }));

    expect(await screen.findByText("AAAA-BBBB")).toBeInTheDocument();
    expect(screen.getByText("CCCC-DDDD")).toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: /i have saved these codes/i }));
    await waitFor(() => expect(replace).toHaveBeenCalledWith("/"));
  });
});
