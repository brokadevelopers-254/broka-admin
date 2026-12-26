import { OrdersWorkspace } from "@/components/dashboard/marketplace/orders-workspace";

export default async function OrdersPage({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const sp = await searchParams;
  const pick = (k: string) => (typeof sp[k] === "string" && (sp[k] as string).length <= 100 ? (sp[k] as string) : "");
  const view = pick("view") || "all";
  const buyerId = pick("buyer_id");
  const sellerId = pick("seller_id");
  const storeId = pick("store_id");
  const search = pick("search");
  const sort = pick("sort") || "newest";
  const dateFrom = pick("date_from").slice(0, 10);
  const dateTo = pick("date_to").slice(0, 10);
  const key = `${view}|${buyerId}|${sellerId}|${storeId}|${search}|${sort}|${dateFrom}|${dateTo}`;
  return <OrdersWorkspace key={key} initialView={view} initialBuyerId={buyerId} initialSellerId={sellerId} initialStoreId={storeId} initialSearch={search} initialSort={sort} initialDateFrom={dateFrom} initialDateTo={dateTo} />;
}
