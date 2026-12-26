import { StoresWorkspace } from "@/components/dashboard/marketplace/stores-workspace";

export default async function StoresPage({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const sp = await searchParams;
  const pick = (k: string, max = 100) => (typeof sp[k] === "string" && (sp[k] as string).length <= max ? (sp[k] as string) : "");
  const ownerId = pick("owner_id", 64);
  const search = pick("search");
  const sort = pick("sort") || "newest";
  const dateFrom = pick("date_from").slice(0, 10);
  const dateTo = pick("date_to").slice(0, 10);
  return (
    <StoresWorkspace
      key={`${ownerId}|${search}|${sort}|${dateFrom}|${dateTo}`}
      initialOwnerId={ownerId}
      initialSearch={search}
      initialSort={sort}
      initialDateFrom={dateFrom}
      initialDateTo={dateTo}
    />
  );
}
