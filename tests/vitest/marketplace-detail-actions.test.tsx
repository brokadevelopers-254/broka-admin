import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("@/hooks/use-admin-resource", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/hooks/use-admin-resource")>()),
  useAdminResource: vi.fn(),
  useAdminDetail: vi.fn(),
}));

vi.mock("@/lib/api/marketplace-client", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/lib/api/marketplace-client")>()),
  marketplaceRequest: vi.fn(),
}));

vi.mock("@/lib/api/governance-client", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/lib/api/governance-client")>()),
  governanceRequest: vi.fn(async () => ({ ok: true })),
}));

import { useAdminDetail, useAdminResource } from "@/hooks/use-admin-resource";
import { MarketplaceRequestError } from "@/lib/api/marketplace-client";
import { marketplaceRequest } from "@/lib/api/marketplace-client";
import { governanceRequest } from "@/lib/api/governance-client";
import { StoreDetailView } from "@/components/dashboard/marketplace/store-detail-view";
import { OrderDetailView } from "@/components/dashboard/marketplace/order-detail-view";
import fixtures from "./fixtures/marketplace-contracts.json";

function okQuery(data: unknown, extra: Record<string, unknown> = {}) {
  return {
    data,
    isLoading: false,
    isError: false,
    error: null,
    refetch: vi.fn(async () => ({ data })),
    ...extra,
  } as never;
}

function mockHooks(options: {
  detailResource: string;
  detailData: unknown;
  permissions: string[];
  detailRefetch?: ReturnType<typeof vi.fn>;
}) {
  const detailRefetch = options.detailRefetch ?? vi.fn(async () => ({ data: options.detailData }));
  vi.mocked(useAdminDetail).mockImplementation((resource) =>
    resource === options.detailResource ? okQuery(options.detailData, { refetch: detailRefetch }) : okQuery(undefined),
  );
  vi.mocked(useAdminResource).mockImplementation((resource) =>
    resource === "adminAuthStatus" ? okQuery({ permissions: options.permissions }) : okQuery(undefined),
  );
  return { detailRefetch };
}

function renderWithClient(ui: React.ReactElement) {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return render(<QueryClientProvider client={client}>{ui}</QueryClientProvider>);
}

beforeEach(() => {
  vi.clearAllMocks();
  vi.mocked(governanceRequest).mockResolvedValue({ ok: true } as never);
});

describe("StoreDetailView", () => {
  it("separates shop moderation from owner account state and hides actions without permission", () => {
    mockHooks({ detailResource: "marketplaceStoreDetail", detailData: fixtures.storeDetail, permissions: [] });
    renderWithClient(<StoreDetailView storeId={fixtures.storeDetail.store.id} />);

    expect(screen.getByText(fixtures.storeDetail.store.name)).toBeInTheDocument();
    expect(screen.getByText(/Store-level moderation \(separate from the owner's account\)/)).toBeInTheDocument();
    expect(screen.getByText(/Shop's own open\/closed toggle/)).toBeInTheDocument();
    expect(screen.getByText("Read-only access")).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Suspend shop" })).not.toBeInTheDocument();

    const ownerLink = screen.getAllByRole("link", { name: fixtures.storeDetail.store.owner.name ?? "Unknown" })[0];
    expect(ownerLink).toHaveAttribute("href", `/users/${fixtures.storeDetail.store.owner.id}`);
  });

  it("offers resume instead of pause when new orders are already paused", () => {
    const pausedDetail = {
      ...fixtures.storeDetail,
      store: { ...fixtures.storeDetail.store, admin_orders_paused: true, admin_orders_pause_reason: "Stock count" },
    };
    mockHooks({ detailResource: "marketplaceStoreDetail", detailData: pausedDetail, permissions: ["can_manage_admin_stores"] });
    renderWithClient(<StoreDetailView storeId={pausedDetail.store.id} />);

    expect(screen.getByRole("button", { name: "Resume new orders" })).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /Pause new orders/ })).not.toBeInTheDocument();
    expect(screen.getByRole("link", { name: /Open in unified investigation/ })).toHaveAttribute(
      "href",
      `/investigate?q=${encodeURIComponent(pausedDetail.store.name)}`,
    );
  });

  it("submits a moderation note with expected_version and refetches detail", async () => {
    const detailRefetch = vi.fn(async () => ({ data: fixtures.storeDetail }));
    mockHooks({
      detailResource: "marketplaceStoreDetail",
      detailData: fixtures.storeDetail,
      permissions: ["can_manage_admin_stores"],
      detailRefetch,
    });
    vi.mocked(marketplaceRequest).mockResolvedValue(fixtures.storeActionOut as never);

    renderWithClient(<StoreDetailView storeId={fixtures.storeDetail.store.id} />);
    fireEvent.click(screen.getByRole("button", { name: "Record moderation note" }));

    const dialog = screen.getByRole("dialog");
    fireEvent.change(within(dialog).getByLabelText(/Moderation note summary/), {
      target: { value: "Reviewed supplier receipts" },
    });
    fireEvent.click(within(dialog).getByRole("button", { name: "Record moderation note" }));

    await waitFor(() => expect(marketplaceRequest).toHaveBeenCalledTimes(1));
    const [path, body, opts] = vi.mocked(marketplaceRequest).mock.calls[0];
    expect(path).toBe(`admin/marketplace/stores/${fixtures.storeDetail.store.id}/actions`);
    expect(body).toMatchObject({
      action: "note",
      reason: "Reviewed supplier receipts",
      expected_version: fixtures.storeDetail.store.moderation_version,
    });
    expect(typeof opts?.idempotencyKey).toBe("string");

    await waitFor(() => expect(screen.getByText("Shop moderation entry recorded.")).toBeInTheDocument());
    expect(detailRefetch).toHaveBeenCalled();
  });

  it("parks a suspend action on REAUTH_REQUIRED, runs step-up reauth, and replays once", async () => {
    mockHooks({
      detailResource: "marketplaceStoreDetail",
      detailData: fixtures.storeDetail,
      permissions: ["can_manage_admin_stores"],
    });
    vi.mocked(marketplaceRequest)
      .mockRejectedValueOnce(new MarketplaceRequestError("Reauthentication is required.", 403, "REAUTH_REQUIRED"))
      .mockResolvedValueOnce(fixtures.storeActionOut as never);

    renderWithClient(<StoreDetailView storeId={fixtures.storeDetail.store.id} />);
    fireEvent.click(screen.getByRole("button", { name: "Suspend shop" }));

    const actionDialog = screen.getByRole("dialog", { name: new RegExp(`Suspend shop — `) });
    fireEvent.change(within(actionDialog).getByLabelText(/^Reason/), {
      target: { value: "Confirmed counterfeit stock in store" },
    });
    fireEvent.click(within(actionDialog).getByRole("button", { name: "Suspend shop" }));

    // Step-up dialog opens and original action has NOT run a second time yet.
    await waitFor(() => expect(screen.getByText("Confirm it is you")).toBeInTheDocument());
    expect(marketplaceRequest).toHaveBeenCalledTimes(1);
    expect(screen.queryByText("Shop suspended. The owner's account was not affected.")).not.toBeInTheDocument();

    fireEvent.change(screen.getByLabelText("Password"), { target: { value: "my-password-123" } });
    fireEvent.change(screen.getByLabelText("Verification code"), { target: { value: "123456" } });
    fireEvent.click(screen.getByRole("button", { name: "Confirm and continue" }));

    await waitFor(() => expect(marketplaceRequest).toHaveBeenCalledTimes(2));
    expect(governanceRequest).toHaveBeenCalledWith("admin/auth/reauth", {
      password: "my-password-123",
      code: "123456",
    });
    const firstBody = vi.mocked(marketplaceRequest).mock.calls[0][1];
    const secondBody = vi.mocked(marketplaceRequest).mock.calls[1][1];
    expect(secondBody).toEqual(firstBody);
    expect(secondBody).toMatchObject({ action: "suspend", reason: "Confirmed counterfeit stock in store" });

    await waitFor(() => expect(screen.getByText("Shop suspended. The owner's account was not affected.")).toBeInTheDocument());
    expect(screen.queryByText("Confirm it is you")).not.toBeInTheDocument();
  });
});

describe("OrderDetailView", () => {
  it("renders lifecycle, payment honesty and conversation authorisation notice", () => {
    const orderData = {
      ...fixtures.orderDetail,
      conversation: { available: false, reason: "Requires can_view_order_conversations_admin.", messages: [] },
      payment_deadline: {
        ...fixtures.orderDetail.payment_deadline,
        history: [{
          id: "ev_ext_1", kind: "payment_extension_approved", label: "Payment deadline extended",
          actor_role: "seller", actor_id: "u1", from_status: null, to_status: null,
          revision: 2, detail: null, created_at: "2026-12-24T12:00:00Z",
        }],
      },
    };
    mockHooks({ detailResource: "marketplaceOrderDetail", detailData: orderData, permissions: ["can_view_store_orders_admin"] });
    renderWithClient(<OrderDetailView orderId={orderData.id} />);

    expect(screen.getAllByText(orderData.reference).length).toBeGreaterThan(0);
    expect(screen.getByText("Reported payment status (unverified by BROKA)")).toBeInTheDocument();
    expect(screen.getAllByText("Requires can_view_order_conversations_admin.").length).toBeGreaterThan(0);
    expect(screen.getByText("Inventory reservation history")).toBeInTheDocument();
    expect(screen.getByText("Order event timeline")).toBeInTheDocument();
    expect(screen.getByText("Payment deadline & extension history")).toBeInTheDocument();
    expect(screen.getByText("Payment deadline extended")).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Buyer's orders across shops" })).toHaveAttribute("href", `/orders?buyer_id=${orderData.buyer.id}`);
    expect(screen.getByRole("link", { name: "Complaints about seller" })).toHaveAttribute("href", `/complaints?about=${orderData.seller.id}`);
    expect(screen.getByText("Read-only access")).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Flag for review" })).not.toBeInTheDocument();
    expect(screen.getByRole("link", { name: orderData.buyer.name ?? orderData.buyer.id })).toHaveAttribute(
      "href",
      `/users/${orderData.buyer.id}`,
    );
  });

  it("sends expected_version 0 and restriction_kind for a first operational restriction without touching lifecycle", async () => {
    const orderData = { ...fixtures.orderDetail, investigation: null };
    mockHooks({
      detailResource: "marketplaceOrderDetail",
      detailData: orderData,
      permissions: ["can_investigate_store_orders_admin"],
    });
    vi.mocked(marketplaceRequest).mockResolvedValue(fixtures.orderActionOut as never);

    renderWithClient(<OrderDetailView orderId={orderData.id} />);
    fireEvent.click(screen.getByRole("button", { name: "Operational restriction" }));

    const dialog = screen.getByRole("dialog");
    fireEvent.change(within(dialog).getByLabelText(/Restriction type/), { target: { value: "fraud_review" } });
    fireEvent.change(within(dialog).getByLabelText(/Justification/), { target: { value: "Unusual payment reference pattern" } });
    fireEvent.click(within(dialog).getByRole("button", { name: "Operational restriction" }));

    await waitFor(() => expect(marketplaceRequest).toHaveBeenCalledTimes(1));
    const [path, body] = vi.mocked(marketplaceRequest).mock.calls[0];
    expect(path).toBe(`admin/marketplace/orders/${orderData.id}/actions`);
    expect(body).toMatchObject({
      action: "restrict",
      reason: "Unusual payment reference pattern",
      restriction_kind: "fraud_review",
      expected_version: 0,
    });
    expect(body).not.toHaveProperty("status");
    expect(body).not.toHaveProperty("payment_status");

    await waitFor(() =>
      expect(screen.getByText(/Order lifecycle, stock and payment state are unchanged\./)).toBeInTheDocument(),
    );
  });
});
