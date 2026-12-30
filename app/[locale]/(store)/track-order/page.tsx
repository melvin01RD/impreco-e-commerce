import type { Metadata } from "next";
import { setRequestLocale } from "next-intl/server";
import { RouteMessages } from "@/components/language/route-messages";
import { TrackOrderContent } from "@/components/store/track-order-content";
import { storePhraseFor } from "@/lib/i18n/phrases/store";

interface TrackOrderPageProps {
  params: Promise<{ locale: string }>;
  searchParams: Promise<{ orderId?: string; orderNumber?: string }>;
}

export async function generateMetadata({
  params,
}: {
  params: Promise<{ locale: string }>;
}): Promise<Metadata> {
  const { locale } = await params;
  const tp = storePhraseFor(locale);

  return {
    title: tp("Track Order"),
    description: tp("Track your order using your order number and checkout contact details."),
  };
}

export default async function TrackOrderPage({
  params,
  searchParams,
}: TrackOrderPageProps) {
  const { locale } = await params;
  const { orderId, orderNumber } = await searchParams;
  setRequestLocale(locale);

  return (
    <RouteMessages namespaces={["orders"]}>
      <TrackOrderContent initialOrderNumber={orderNumber || orderId || ""} />
    </RouteMessages>
  );
}
