import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

import { MassRestrictionsPanel } from "@/components/dashboard/security/mass-restrictions-panel";

function renderPanel() {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  const run = vi.fn(async (action: () => Promise<unknown>, onSuccess: (result: unknown) => void) => {
    onSuccess(await action());
  });
  const notify = vi.fn();
  render(
    <QueryClientProvider client={client}>
      <MassRestrictionsPanel run={run as never} notify={notify} />
    </QueryClientProvider>,
  );
  return { run, notify };
}

beforeEach(() => {
  vi.stubGlobal("fetch", vi.fn(async () => new Response(JSON.stringify({
    ok: true,
    approval_required: true,
    message: "This sensitive action requires approval by a second authorised administrator.",
    approval: { id: "apr_9", action_type: "users.mass_restrict", target_type: "users", target_id: "mass", status: "pending", reason: "Fraud ring", requested_at: "2026-12-25T10:00:00Z", expires_at: "2026-12-25T10:30:00Z" },
  }), { status: 202, headers: { "content-type": "application/json" } })));
});

describe("MassRestrictionsPanel", () => {
  it("deduplicates ids and refuses to review without a reason", () => {
    renderPanel();
    fireEvent.change(screen.getByPlaceholderText("usr_123, usr_456"), { target: { value: "u1, u2\nu1" } });
    fireEvent.click(screen.getByRole("button", { name: /review request/i }));
    expect(screen.getByRole("alert")).toHaveTextContent(/at least 3 characters/i);
    expect(screen.queryByRole("dialog")).toBeNull();
  });

  it("submits the reviewed list for approval with an idempotency key and never claims it was applied", async () => {
    const fetchMock = vi.fn(async () => new Response(JSON.stringify({ ok: true, approval_required: true, message: "pending", approval: { id: "apr_9", action_type: "users.mass_restrict", status: "pending", reason: "Fraud ring" } }), { status: 202, headers: { "content-type": "application/json" } }));
    vi.stubGlobal("fetch", fetchMock);
    const { notify } = renderPanel();

    fireEvent.change(screen.getByPlaceholderText("usr_123, usr_456"), { target: { value: "u1, u2\nu1" } });
    fireEvent.change(screen.getByPlaceholderText(/Evidence and why/i), { target: { value: "Fraud ring" } });
    fireEvent.click(screen.getByRole("button", { name: /review request/i }));

    const dialog = screen.getByRole("dialog", { name: "Submit mass restriction for approval?" });
    expect(within(dialog).getByText("u1, u2")).toBeInTheDocument();
    fireEvent.click(within(dialog).getByRole("button", { name: /submit for approval/i }));

    await waitFor(() => expect(notify).toHaveBeenCalledWith(expect.stringMatching(/submitted for restriction/i), "success"));
    const [url, init] = fetchMock.mock.calls[0] as unknown as [string, RequestInit];
    expect(url).toBe("/api/broka/admin/governance/mass-restrictions");
    expect(new Headers(init.headers).get("X-Idempotency-Key")).toMatch(/.{8,}/);
    expect(JSON.parse(String(init.body))).toEqual({ user_ids: ["u1", "u2"], action: "restrict", duration: null, reason: "Fraud ring" });
  });
});
