import { StoreDetailView } from "@/components/dashboard/marketplace/store-detail-view";

export default async function StoreRecordPage({ params }: { params: Promise<{ storeId: string }> }) {
  const { storeId } = await params;
  return <StoreDetailView storeId={storeId} />;
}
