import { getLocale, getTranslations } from "next-intl/server";
import { ExternalLink } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import {
  isAwaitingBankTransfer,
  type OrderBankTransfer,
} from "@/lib/payments/bank-transfer";

/** The transfer a storefront order waits for, and the receipt sent for it. */
export async function OrderBankTransferCard({
  order,
}: {
  order: {
    _id: unknown;
    status?: string;
    paymentStatus?: string;
    paymentMethod?: string;
    bankTransfer?: OrderBankTransfer;
  };
}) {
  const transfer = order.bankTransfer;
  if (!transfer) return null;
  const [t, locale] = await Promise.all([getTranslations("bankTransfer"), getLocale()]);
  const date = (value: Date | string) =>
    new Date(value).toLocaleString(locale, {
      dateStyle: "medium",
      timeStyle: "short",
      timeZone: "America/Santo_Domingo",
    });
  const awaiting = isAwaitingBankTransfer(order);

  return (
    <Card>
      <CardHeader>
        <CardTitle className="text-base">{t("method")}</CardTitle>
      </CardHeader>
      <CardContent className="space-y-3 text-sm">
        {awaiting ? <p>{t("admin.confirmHint")}</p> : null}
        {awaiting && transfer.dueAt && !transfer.receipt ? (
          <p className="text-muted-foreground">
            {t("admin.dueAt", { date: date(transfer.dueAt) })}
          </p>
        ) : null}
        {transfer.receipt ? (
          <div className="flex flex-wrap items-center justify-between gap-3 rounded-md border p-3">
            <div className="min-w-0">
              <p className="break-all font-medium">{transfer.receipt.filename}</p>
              <p className="text-muted-foreground">
                {t("admin.receiptAt", { date: date(transfer.receipt.uploadedAt) })}
              </p>
            </div>
            <Button asChild variant="outline" size="sm">
              <a
                href={`/api/admin/orders/${String(order._id)}/bank-transfer-receipt`}
                target="_blank"
                rel="noreferrer"
              >
                <ExternalLink className="mr-2 h-4 w-4" />
                {t("admin.viewReceipt")}
              </a>
            </Button>
          </div>
        ) : (
          <p className="text-muted-foreground">{t("admin.noReceipt")}</p>
        )}
      </CardContent>
    </Card>
  );
}
