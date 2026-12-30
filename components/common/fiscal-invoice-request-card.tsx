"use client";

import type { ReactNode } from "react";
import { useTranslations } from "next-intl";
import { ReceiptText } from "lucide-react";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import type { FiscalInvoiceRequest } from "@/lib/validations/fiscal-invoice-request";
import { cn } from "@/lib/utils";

/**
 * Who the shopper asked the fiscal invoice to be made out to. Shared by their
 * own order page and the store's, which adds what to do about it as children.
 */
export function FiscalInvoiceRequestCard({
  request,
  className,
  columns,
  children,
}: {
  request?: FiscalInvoiceRequest;
  className?: string;
  /** Spread the details across a full-width card. */
  columns?: boolean;
  children?: ReactNode;
}) {
  const t = useTranslations("fiscalInvoiceRequest");
  if (!request) return null;
  const rows: Array<[string, string | undefined]> = [
    [request.taxId.length === 11 ? t("cedula") : t("rnc"), request.taxId],
    [t("legalName"), request.legalName],
    [t("email"), request.email],
    [t("address"), request.address],
  ];

  return (
    <Card className={className ?? "gap-4"}>
      <CardHeader>
        <CardTitle className="flex items-center gap-2 text-base">
          <ReceiptText className="h-4 w-4" />
          {t("requested")}
        </CardTitle>
      </CardHeader>
      <CardContent className="space-y-4 text-sm">
        <div className={cn("grid gap-3", columns && "gap-x-6 sm:grid-cols-2 lg:grid-cols-4")}>
          {rows.map(([label, value]) =>
            value ? (
              <div key={label} className="min-w-0">
                <p className="text-muted-foreground">{label}</p>
                <p className="mt-0.5 break-words font-medium">{value}</p>
              </div>
            ) : null,
          )}
        </div>
        {children}
      </CardContent>
    </Card>
  );
}
