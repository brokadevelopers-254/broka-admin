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

import { useAdminDetail, useAdminResource } from "@/hooks/use-admin-resource";
import { marketplaceRequest } from "@/lib/api/marketplace-client";
import { InvestigateSearchResponseSchema } from "@/lib/api/marketplace-schemas";
import { InvestigateWorkspace } from "@/components/dashboard/marketplace/investigate-workspace";
import { ListingsWorkspace } from "@/components/dashboard/marketplace/listings-workspace";
import { StoresWorkspace } from "@/components/dashboard/marketplace/stores-workspace";
import { OrdersWorkspace } from "@/components/dashboard/marketplace/orders-workspace";
import { EscrowProvidersWorkspace } from "@/components/dashboard/marketplace/escrow-providers-workspace";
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

function renderWithClient(ui: React.ReactElement) {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return render(<QueryClientProvider client={client}>{ui}</QueryClientProvider>);
}

beforeEach(() => {
  vi.clearAllMocks();
});

describe("InvestigateWorkspace", () => {
  const groups = {
    buyers_sellers: [{ id: "u1", label: "Grace Wanjiku", href: "/users/u1", subtitle: "grace@example.com", meta: "Account" }],
    stores: [{ id: "s1", label: "Sunbird Electronics", href: "/stores/s1", subtitle: "sunbird · Electronics", meta: "active" }],
    listings: [{ id: "l1", label: "iPhone 13 Pro", href: "/listings/l1", subtitle: "Electronics", meta: "active" }],
    orders: [{ id: "o1", label: "BK-1234 · submitted", href: "/orders?order=o1", subtitle: "KES 15,000", meta: "submitted" }],
    complaints: [{ id: "c1", label: "Counterfeit charger", href: "/complaints?id=c1", subtitle: "Charger fake", meta: "open" }],
    disputes: [{ id: "d1", label: "Dispute item_not_received", href: "/disputes/d1", subtitle: "Deal D-1", meta: "open" }],
    notifications: [{ id: "n1", label: "Order submitted alert", href: "/orders?order=o1", subtitle: "Alert body", meta: "sent", order_id: "o1" }],
  };
  const searchResult = InvestigateSearchResponseSchema.parse({
    query: "BK",
    groups,
    counts: Object.fromEntries(Object.entries(groups).map(([k, v]) => [k, v.length])),
    total: 7,
  });

  it("links every group to its canonical detail view, including order and complaint deep links", () => {
    vi.mocked(useAdminResource).mockImplementation((resource) =>
      resource === "marketplaceInvestigate" ? okQuery(searchResult) : okQuery(undefined),
    );
    renderWithClient(<InvestigateWorkspace initialQuery="BK" />);

    expect(screen.getByText("7 matching record(s) for “BK”")).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Grace Wanjiku" })).toHaveAttribute("href", "/users/u1");
    expect(screen.getByRole("link", { name: "Sunbird Electronics" })).toHaveAttribute("href", "/stores/s1");
    expect(screen.getByRole("link", { name: "iPhone 13 Pro" })).toHaveAttribute("href", "/listings/l1");
    expect(screen.getByRole("link", { name: "BK-1234 · submitted" })).toHaveAttribute("href", "/orders/o1");
    expect(screen.getByRole("link", { name: "Counterfeit charger" })).toHaveAttribute("href", "/complaints?id=c1");
    expect(screen.getByRole("link", { name: "Dispute item_not_received" })).toHaveAttribute("href", "/disputes/d1");
    expect(screen.getByRole("link", { name: "Order submitted alert" })).toHaveAttribute("href", "/orders/o1");
  });

  it("does not fire a backend search for an empty query shorter than 2 characters", () => {
    vi.mocked(useAdminResource).mockReturnValue(okQuery(undefined));
    renderWithClient(<InvestigateWorkspace />);

    expect(screen.getByText("Start typing above to search across every marketplace record type.")).toBeInTheDocument();
    const calls = vi.mocked(useAdminResource).mock.calls;
    expect(calls[0][0]).toBe("marketplaceInvestigate");
    expect(calls[0][2]).toBe(false);
  });
});

describe("ListingsWorkspace", () => {
  it("switches between listings, featured placements and repeat offenders and creates a dated placement", async () => {
    const offendersData = {
      items: [{
        seller: { id: "u-off", name: "Repeat Seller", email: null, account_status: "active" },
        moderation_actions: 4, listings_affected: 3, complaints_against_user: 5,
        last_action_at: "2026-12-20T10:00:00Z",
      }],
      window_days: 90, min_actions: 2, limit: 50, offset: 0,
    };
    vi.mocked(useAdminResource).mockImplementation((resource) => {
      if (resource === "adminAuthStatus") return okQuery({ permissions: ["can_manage_featured_listings", "can_moderate_admin_listings"] });
      if (resource === "marketplaceListings") return okQuery(fixtures.listingsList);
      if (resource === "marketplaceFeatured") return okQuery(fixtures.featuredList);
      if (resource === "marketplaceRepeatOffenders") return okQuery(offendersData);
      return okQuery(undefined);
    });
    vi.mocked(marketplaceRequest).mockResolvedValue(fixtures.featuredCreateOut as never);

    renderWithClient(<ListingsWorkspace />);

    const listingName = fixtures.listingsList.items[0].name;
    expect(screen.getByRole("link", { name: listingName })).toHaveAttribute("href", `/listings/${fixtures.listingsList.items[0].id}`);
    expect(screen.getByText("Organic views")).toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: /Featured placements/ }));
    expect(screen.getByText(/Editorial placements set is_featured/)).toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: "New placement" }));
    const dialog = screen.getByRole("dialog");
    fireEvent.change(within(dialog).getByLabelText(/Listing ID/), { target: { value: fixtures.listingDetail.listing.id } });
    fireEvent.change(within(dialog).getByLabelText(/Promotion expiry/), { target: { value: "2027-06-01T10:00" } });
    fireEvent.change(within(dialog).getByLabelText(/Editorial promotion reason/), { target: { value: "Holiday editorial showcase" } });
    fireEvent.click(within(dialog).getByRole("button", { name: "Create placement" }));

    await waitFor(() => expect(marketplaceRequest).toHaveBeenCalledTimes(1));
    const [path, body] = vi.mocked(marketplaceRequest).mock.calls[0];
    expect(path).toBe("admin/marketplace/featured");
    expect(body).toMatchObject({
      listing_id: fixtures.listingDetail.listing.id,
      starts_at: null,
      expires_at: new Date("2027-06-01T10:00").toISOString(),
      reason: "Holiday editorial showcase",
    });
    await waitFor(() => expect(screen.getByText("Featured placement saved.")).toBeInTheDocument());

    fireEvent.click(screen.getByRole("button", { name: "Repeat-offender signals" }));
    expect(screen.getByRole("link", { name: "Repeat Seller" })).toHaveAttribute("href", "/users/u-off");
    expect(screen.getByText("Moderation actions")).toBeInTheDocument();
  });
});

describe("EscrowProvidersWorkspace", () => {
  const baseItem = fixtures.escrowList.items[0];
  const multiList = {
    ...fixtures.escrowList,
    items: [
      baseItem, // kenyaescrow, under_review
      { ...baseItem, id: "draft_one", name: "Draft One", status: "draft" },
      { ...baseItem, id: "susp_one", name: "Susp One", status: "suspended" },
    ],
  };

  function detailFor(id: string) {
    const item = multiList.items.find((i) => i.id === id) ?? baseItem;
    return {
      ...fixtures.escrowDetail,
      record: { ...fixtures.escrowDetail.record, id: item.id, display_name: item.name, status: item.status },
    };
  }

  function setupEscrowMocks(permissions: string[]) {
    vi.mocked(useAdminResource).mockImplementation((resource) => {
      if (resource === "escrowProviders") return okQuery(multiList);
      if (resource === "adminAuthStatus") return okQuery({ permissions });
      return okQuery(undefined);
    });
    vi.mocked(useAdminDetail).mockImplementation((_resource, id) =>
      id ? okQuery(detailFor(id)) : okQuery(undefined),
    );
  }

  it("states non-custodial policy, filters status tabs and hides actions without permission", () => {
    setupEscrowMocks(["can_view_escrow_providers"]);
    renderWithClient(<EscrowProvidersWorkspace />);

    expect(screen.getByText(/never an escrow custodian/)).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /Create provider draft/ })).not.toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: /^Drafts/ }));
    expect(screen.getByRole("button", { name: /Draft One/ })).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /Kenya Escrow/ })).not.toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: /Draft One/ }));
    expect(screen.getByRole("heading", { name: "Draft One" })).toBeInTheDocument();
  });

  it("respects the transition graph for suspended providers and permission split", () => {
    // Full permissions on suspended provider: only review and reject, never direct approve or suspend.
    setupEscrowMocks(["can_manage_escrow_providers", "can_approve_escrow_providers"]);
    renderWithClient(<EscrowProvidersWorkspace />);
    fireEvent.click(screen.getByRole("button", { name: /Susp One/ }));

    expect(screen.getByText(/Suspended providers are not reinstated straight to approved/)).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Move to review" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Reject listing (two-person approval)" })).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Approve (two-person approval)" })).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Suspend listing (two-person approval)" })).not.toBeInTheDocument();
  });

  it("hides Move to review from an approver who lacks MANAGE_ESCROW_PROVIDERS", () => {
    setupEscrowMocks(["can_approve_escrow_providers", "can_view_escrow_providers"]);
    renderWithClient(<EscrowProvidersWorkspace />);
    fireEvent.click(screen.getByRole("button", { name: /Susp One/ }));

    expect(screen.queryByRole("button", { name: "Move to review" })).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /Edit details/ })).not.toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Reject listing (two-person approval)" })).toBeInTheDocument();
  });

  it("treats a 202 approval envelope as staged, never as an applied status change", async () => {
    setupEscrowMocks(["can_manage_escrow_providers", "can_approve_escrow_providers"]);
    vi.mocked(marketplaceRequest).mockResolvedValue(fixtures.escrowPendingOut as never);

    renderWithClient(<EscrowProvidersWorkspace />);
    fireEvent.click(screen.getByRole("button", { name: /Kenya Escrow/ }));
    fireEvent.click(screen.getByRole("button", { name: "Approve (two-person approval)" }));

    const dialog = screen.getByRole("dialog");
    fireEvent.change(within(dialog).getByLabelText(/Reason \(min 5 chars\)/), {
      target: { value: "Compliance sign-off for provider listing" },
    });
    fireEvent.click(within(dialog).getByRole("button", { name: "Submit for approval" }));

    await waitFor(() => expect(marketplaceRequest).toHaveBeenCalledTimes(1));
    await waitFor(() => expect(screen.getByText(/The directory status has NOT changed yet/)).toBeInTheDocument());
    expect(screen.getByText(new RegExp(fixtures.escrowPendingOut.approval.id))).toBeInTheDocument();
    expect(screen.queryByText(/Provider status updated to approved/)).not.toBeInTheDocument();
  });

  it("reuses the same idempotency key when retrying a failed draft creation from the dialog", async () => {
    setupEscrowMocks(["can_manage_escrow_providers"]);
    vi.mocked(marketplaceRequest)
      .mockRejectedValueOnce(new Error("Network timeout while creating draft"))
      .mockResolvedValueOnce(fixtures.escrowCreateOut as never);

    renderWithClient(<EscrowProvidersWorkspace />);
    fireEvent.click(screen.getByRole("button", { name: /Create provider draft/ }));

    const dialog = screen.getByRole("dialog");
    fireEvent.change(within(dialog).getByLabelText(/Provider id/), { target: { value: "escrow_test_ke" } });
    fireEvent.change(within(dialog).getByLabelText(/^Display name/), { target: { value: "Escrow Test KE" } });
    fireEvent.change(within(dialog).getByLabelText(/Reason for adding this draft/), { target: { value: "Adding a draft provider for compliance review" } });
    fireEvent.click(within(dialog).getByRole("button", { name: "Create draft" }));

    await waitFor(() => expect(within(dialog).getByRole("alert")).toHaveTextContent("Network timeout while creating draft"));

    fireEvent.click(within(dialog).getByRole("button", { name: "Create draft" }));
    await waitFor(() => expect(screen.getByText("Draft escrow_test_ke created.")).toBeInTheDocument());

    expect(marketplaceRequest).toHaveBeenCalledTimes(2);
    const firstKey = vi.mocked(marketplaceRequest).mock.calls[0][2]?.idempotencyKey;
    const secondKey = vi.mocked(marketplaceRequest).mock.calls[1][2]?.idempotencyKey;
    expect(firstKey).toBeTruthy();
    expect(secondKey).toBe(firstKey);
  });
});

describe("URL-driven entity filters for contextual investigation links", () => {
  it("passes owner_id, buyer_id and seller_id filters to the backend resources and clears them", () => {
    vi.mocked(useAdminResource).mockReturnValue(okQuery(undefined, { isLoading: true }));
    const { unmount: u1 } = renderWithClient(<StoresWorkspace initialOwnerId="owner-123" />);
    let call = vi.mocked(useAdminResource).mock.calls.at(-1);
    expect((call?.[1] as URLSearchParams).get("owner_id")).toBe("owner-123");
    fireEvent.click(screen.getByRole("button", { name: "Clear owner filter" }));
    call = vi.mocked(useAdminResource).mock.calls.at(-1);
    expect((call?.[1] as URLSearchParams).get("owner_id")).toBeNull();
    u1();

    const { unmount: u2 } = renderWithClient(<OrdersWorkspace initialBuyerId="buyer-9" initialView="pending_seller_response" />);
    call = vi.mocked(useAdminResource).mock.calls.at(-1);
    expect((call?.[1] as URLSearchParams).get("buyer_id")).toBe("buyer-9");
    expect((call?.[1] as URLSearchParams).get("view")).toBe("pending_seller_response");
    u2();

    renderWithClient(<ListingsWorkspace initialSellerId="seller-7" />);
    const listingCall = vi.mocked(useAdminResource).mock.calls.find((c) => c[0] === "marketplaceListings");
    expect((listingCall?.[1] as URLSearchParams).get("seller_id")).toBe("seller-7");

    // Invalid view values from a URL never reach the backend (fall back to "all").
    renderWithClient(<OrdersWorkspace initialView="bogus_view" />);
    const lastOrders = [...vi.mocked(useAdminResource).mock.calls].reverse().find((c) => c[0] === "marketplaceOrders");
    expect((lastOrders?.[1] as URLSearchParams).get("view")).toBe("all");
  });
});
