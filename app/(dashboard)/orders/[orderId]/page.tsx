import { OrderDetailView } from "@/components/dashboard/marketplace/order-detail-view";

export default async function OrderRecordPage({ params }: { params: Promise<{ orderId: string }> }) {
  const { orderId } = await params;
  return <OrderDetailView orderId={orderId} />;
}
