import { ListingDetailView } from "@/components/dashboard/marketplace/listing-detail-view";

export default async function ListingRecordPage({ params }: { params: Promise<{ listingId: string }> }) {
  const { listingId } = await params;
  return <ListingDetailView listingId={listingId} />;
}
