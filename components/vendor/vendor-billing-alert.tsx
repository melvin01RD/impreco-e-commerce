"use client";

import { useState } from "react";
import { CreditCard } from "lucide-react";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { toast } from "@/components/ui/toast-notification";
import { SubscriptionPaymentDialog } from "@/components/vendor/subscription-payment-dialog";
import { useOfficePhrase } from "@/hooks/use-office-phrase";
import { readerLocale } from "@/lib/intl/reader-locale";

/**
 * Past-due banner. Stripe subscriptions route to the Stripe billing portal
 * (Stripe owns their retries); every other provider renews with a one-shot
 * charge through the gateway picker.
 */
export function VendorBillingAlert({
  locale,
  provider,
  gracePeriodEnd,
}: {
  locale: string;
  provider?: string | null;
  gracePeriodEnd?: string | null;
}) {
  const tp = useOfficePhrase();
  const [loading, setLoading] = useState(false);
  const [renewOpen, setRenewOpen] = useState(false);
  const isStripe = provider === "stripe";

  async function openPortal() {
    setLoading(true);
    try {
      const response = await fetch("/api/vendor/subscription/portal", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ locale }),
      });
      const body = await response.json().catch(() => null);
      if (!response.ok || !body?.data?.url) {
        toast.error(body?.message || tp("Could not open billing settings"));
        return;
      }
      window.location.assign(body.data.url);
    } catch {
      toast.error(tp("Could not open billing settings"));
    } finally {
      setLoading(false);
    }
  }

  return (
    <>
      <Alert variant="destructive">
        <CreditCard className="h-4 w-4" />
        <AlertTitle>
          {isStripe ? tp("Subscription payment failed") : tp("Subscription renewal due")}
        </AlertTitle>
        <AlertDescription className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
          <span>
            {isStripe ? tp("Update your payment method") : tp("Renew your plan")}
            {gracePeriodEnd
              ? tp("before {gracePeriodEnd}", { gracePeriodEnd: new Date(gracePeriodEnd).toLocaleString(readerLocale()) })
              : tp("during the grace period")}{" "}
            {tp("to keep your store active.")}
          </span>
          <Button
            type="button"
            size="sm"
            variant="outline"
            onClick={isStripe ? openPortal : () => setRenewOpen(true)}
            disabled={loading}
            className="shrink-0"
          >
            {loading ? tp("Opening...") : isStripe ? tp("Update payment") : tp("Renew now")}
          </Button>
        </AlertDescription>
      </Alert>
      {!isStripe ? (
        <SubscriptionPaymentDialog
          open={renewOpen}
          onOpenChange={setRenewOpen}
          locale={locale}
          endpoint="/api/vendor/subscription/renew"
          excludeStripe
          title={tp("Renew your plan")}
          description={tp("Pay for the next billing period to keep your store active.")}
        />
      ) : null}
    </>
  );
}
