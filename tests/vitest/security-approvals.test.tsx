import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("@/hooks/use-admin-resource", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/hooks/use-admin-resource")>()),
  useAdminResource: vi.fn(),
}));

import { useAdminResource } from "@/hooks/use-admin-resource";
import { ApprovalsPanel } from "@/components/dashboard/security/approvals-panel";

const pendingOwn = {
  id: "apr_1",
  action_type: "admin.roles_assign",
  target_type: "user",
  target_id: "usr_2",
  status: "pending",
  reason: "Move Grace into the operations role",
  requested_by_id: "usr_1",
  requested_by_name: "Ada",
  requested_at: "2026-12-25T10:00:00Z",
  expires_at: "2026-12-25T10:30:00Z",
};

const pendingOther = {
  ...pendingOwn,
  id: "apr_2",
  reason: "Restrict five accounts reported for fraud",
  action_type: "users.mass_restrict",
  requested_by_id: "usr_2",
  requested_by_name: "Grace",
  payload: { user_ids: ["u1", "u2"], action: "restrict" },
};

function renderPanel(options: { items?: unknown[]; currentUserId?: string } = {}) {
  vi.mocked(useAdminResource).mockReturnValue({
    isLoading: false,
    isError: false,
    error: null,
    data: { items: options.items ?? [pendingOwn, pendingOther], total: 2 },
  } as never);
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  const run = vi.fn(async (action: () => Promise<unknown>, onSuccess: (result: unknown) => void) => {
    onSuccess(await action());
  });
  const notify = vi.fn();
  render(
    <QueryClientProvider client={client}>
      <ApprovalsPanel currentUserId={options.currentUserId ?? "usr_1"} canManageGovernance notify={notify} run={run as never} />
    </QueryClientProvider>,
  );
  return { run, notify };
}

beforeEach(() => {
  vi.stubGlobal("fetch", vi.fn(async () => new Response(JSON.stringify({ ok: true, status: "executed", approval: pendingOther, result: { ok: true }, replayed: false }), { status: 200, headers: { "content-type": "application/json" } })));
});

describe("ApprovalsPanel", () => {
  it("never offers approve/reject on the administrator's own request", () => {
    renderPanel();
    const ownCard = screen.getByText("Move Grace into the operations role").closest("li")!;
    expect(within(ownCard).queryByRole("button", { name: /approve/i })).toBeNull();
    expect(within(ownCard).getByText(/you cannot approve your own request/i)).toBeInTheDocument();
    expect(within(ownCard).getByRole("button", { name: /cancel request/i })).toBeInTheDocument();
  });

  it("approves another administrator's request with an idempotency key and confirms execution", async () => {
    const fetchMock = vi.fn(async () => new Response(JSON.stringify({ ok: true, status: "executed", approval: { ...pendingOther, status: "executed" }, result: { ok: true }, replayed: false }), { status: 200, headers: { "content-type": "application/json" } }));
    vi.stubGlobal("fetch", fetchMock);
    const { notify } = renderPanel();

    const card = screen.getByText("Restrict five accounts reported for fraud").closest("li")!;
    fireEvent.click(within(card).getByRole("button", { name: /approve/i }));
    const dialog = screen.getByRole("dialog", { name: "Approve this request?" });
    fireEvent.click(within(dialog).getByRole("button", { name: /approve and execute/i }));

    await waitFor(() => expect(notify).toHaveBeenCalledWith(expect.stringMatching(/approved and executed/i), "success"));
    expect(fetchMock).toHaveBeenCalledWith(
      "/api/broka/admin/governance/approvals/apr_2/approve",
      expect.objectContaining({ method: "POST" }),
    );
    const init = (fetchMock.mock.calls[0] as unknown as [string, RequestInit])[1];
    expect(new Headers(init.headers).get("X-Idempotency-Key")).toMatch(/.{8,}/);
    expect(JSON.parse(String(init.body))).toEqual({});
  });

  it("requires a written reason before rejecting", async () => {
    const fetchMock = vi.fn(async () => new Response("{}", { status: 200 }));
    vi.stubGlobal("fetch", fetchMock);
    renderPanel();

    const card = screen.getByText("Restrict five accounts reported for fraud").closest("li")!;
    fireEvent.click(within(card).getByRole("button", { name: /reject/i }));
    const dialog = screen.getByRole("dialog", { name: "Reject this request" });
    fireEvent.click(within(dialog).getByRole("button", { name: /reject request/i }));

    expect(within(dialog).getByRole("alert")).toHaveTextContent(/at least 3 characters/i);
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("shows the requested change in the details panel", () => {
    renderPanel();
    const card = screen.getByText("Restrict five accounts reported for fraud").closest("li")!;
    fireEvent.click(within(card).getByRole("button", { name: /details/i }));
    expect(within(card).getByText(/"user_ids"/)).toBeInTheDocument();
  });
});
