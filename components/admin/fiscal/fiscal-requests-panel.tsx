import { getLocale, getTranslations } from "next-intl/server";
import { Button } from "@/components/ui/button";
import { localeHref } from "@/lib/i18n/locale-routing";
import {
  listPendingFiscalRequests,
  PENDING_REQUESTS_LIMIT,
} from "@/lib/fiscal/manual/requests";

/** The fiscal invoices shoppers asked for at checkout, waiting for a case. */
export async function FiscalRequestsPanel({ basePath }: { basePath: string }) {
  const [t, tPayment, locale, requests] = await Promise.all([
    getTranslations("fiscalInvoiceRequest"),
    getTranslations("admin.orderDetails.paymentStatus"),
    getLocale(),
    listPendingFiscalRequests(),
  ]);
  const ordersPath = await localeHref(locale, "/admin/orders");
  const date = (value: string) =>
    new Date(value).toLocaleDateString(locale, {
      dateStyle: "medium",
      timeZone: "America/Santo_Domingo",
    });
  const payment = (status: string) => (tPayment.has(status) ? tPayment(status) : status);

  return (
    <section className="space-y-3 rounded-xl border bg-card p-4 md:p-6">
      <h2 className="text-lg font-semibold">{t("admin.pendingTitle")}</h2>
      <p className="text-sm text-muted-foreground">{t("admin.pendingIntro")}</p>
      {requests.length === 0 ? (
        <p className="text-sm">{t("admin.empty")}</p>
      ) : (
        <div className="overflow-auto">
          <table className="w-full text-left text-sm">
            <thead>
              <tr className="text-muted-foreground">
                <th className="py-2 pr-4 font-medium">{t("admin.order")}</th>
                <th className="py-2 pr-4 font-medium">{t("admin.date")}</th>
                <th className="py-2 pr-4 font-medium">{t("legalName")}</th>
                <th className="py-2 pr-4 font-medium">{t("taxId")}</th>
                <th className="py-2 pr-4 font-medium">{t("admin.total")}</th>
                <th className="py-2 pr-4 font-medium">{t("admin.payment")}</th>
                <th />
              </tr>
            </thead>
            <tbody>
              {requests.map((request) => (
                <tr key={request._id} className="border-t">
                  <td className="py-3 pr-4">
                    <a className="underline" href={`${ordersPath}/${request._id}`}>
                      {request.orderNumber}
                    </a>
                  </td>
                  <td className="whitespace-nowrap py-3 pr-4">{date(request.createdAt)}</td>
                  <td className="py-3 pr-4">{request.fiscalInvoiceRequest.legalName}</td>
                  <td className="py-3 pr-4">{request.fiscalInvoiceRequest.taxId}</td>
                  <td className="whitespace-nowrap py-3 pr-4">
                    {request.currency} {request.total.toFixed(2)}
                  </td>
                  <td className="py-3 pr-4">{payment(request.paymentStatus)}</td>
                  <td className="py-3 text-right">
                    <Button asChild size="sm">
                      <a href={`${basePath}?orderId=${request._id}#preparar`}>
                        {t("admin.prepareShort")}
                      </a>
                    </Button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
      {requests.length === PENDING_REQUESTS_LIMIT ? (
        <p className="text-sm text-muted-foreground">
          {t("admin.more", { count: PENDING_REQUESTS_LIMIT })}
        </p>
      ) : null}
    </section>
  );
}
