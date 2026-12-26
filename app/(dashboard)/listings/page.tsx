import { ListingsWorkspace } from "@/components/dashboard/marketplace/listings-workspace";

export default async function ListingsPage({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const sp = await searchParams;
  const pick = (k: string) => (typeof sp[k] === "string" && (sp[k] as string).length <= 100 ? (sp[k] as string) : "");
  const tab = pick("tab") || "listings";
  const sellerId = pick("seller_id");
  const storeId = pick("store_id");
  const search = pick("search");
  const sort = pick("sort") || "newest";
  const dateFrom = pick("date_from").slice(0, 10);
  const dateTo = pick("date_to").slice(0, 10);
  const key = `${tab}|${sellerId}|${storeId}|${search}|${sort}|${dateFrom}|${dateTo}`;
  return (
    <ListingsWorkspace
      key={key}
      initialTab={tab}
      initialSellerId={sellerId}
      initialStoreId={storeId}
      initialSearch={search}
      initialSort={sort}
      initialDateFrom={dateFrom}
      initialDateTo={dateTo}
    />
  );
}
