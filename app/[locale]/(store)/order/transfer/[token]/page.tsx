import type { Metadata } from "next";
import { getTranslations, setRequestLocale } from "next-intl/server";
import Link from "@/components/language/link";
import { Button } from "@/components/ui/button";
import { BankTransferPanel } from "@/components/orders/bank-transfer-panel";
import { connectDB } from "@/lib/db";
import { getBankTransferView } from "@/lib/orders/bank-transfer-order";
import { readBankTransferToken } from "@/lib/payments/preorder-balance-link";
import { storePhraseFor } from "@/lib/i18n/phrases/store";

/**
 * An order's transfer details, from the link in its email: the way back in for
 * a guest, whose order no account can show. It names the order and the amount
 * only, so a forwarded link exposes no address and no items.
 */

export async function generateMetadata({
  params,
}: {
  params: Promise<{ locale: string }>;
}): Promise<Metadata> {
  const { locale } = await params;
  const tp = storePhraseFor(locale);

  return {
    title: tp("Bank transfer"),
    // A capability URL has no business in a search index.
    robots: { index: false, follow: false },
  };
}

interface PageProps {
  params: Promise<{ locale: string; token: string }>;
}

export default async function BankTransferPage({ params }: PageProps) {
  const { locale, token } = await params;
  setRequestLocale(locale);
  const t = await getTranslations("bankTransfer");

  const orderId = readBankTransferToken(token);
  if (orderId) await connectDB();
  const view = orderId
    ? await getBankTransferView({ orderId, viaLink: true })
    : null;

  return (
    <div className="mx-auto w-full max-w-lg px-4 py-12 sm:py-16">
      <h1 className="mb-6 text-2xl font-semibold">
        {view ? t("orderTitle", { number: view.orderNumber }) : t("invalidLink")}
      </h1>
      {view ? (
        <BankTransferPanel orderId={view.orderId} token={token} initialView={view} />
      ) : (
        <p className="text-sm text-muted-foreground">{t("invalidLinkHint")}</p>
      )}
      <Button asChild variant="outline" className="mt-8">
        <Link href="/">{t("backToStore")}</Link>
      </Button>
    </div>
  );
}
