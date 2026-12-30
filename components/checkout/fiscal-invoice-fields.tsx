"use client";

import { useFormContext } from "react-hook-form";
import { useTranslations } from "next-intl";
import type { CheckoutFormData } from "@/components/checkout/checkout-helpers";
import { Checkbox } from "@/components/ui/checkbox";
import {
  FormControl,
  FormField,
  FormItem,
  FormLabel,
  FormMessage,
} from "@/components/ui/form";
import { Input } from "@/components/ui/input";
import { createFiscalInvoiceRequestSchema } from "@/lib/validations/fiscal-invoice-request";
import type { AccountProfileFormValues } from "@/lib/validations/company-profile";

/** The request's schema with its messages in the visitor's language. */
export function useFiscalInvoiceRequestSchema() {
  const t = useTranslations("fiscalInvoiceRequest");
  return createFiscalInvoiceRequestSchema({
    taxIdInvalid: t("taxIdInvalid"),
    legalNameRequired: t("legalNameRequired"),
    tooLong: t("tooLong"),
  });
}

/**
 * "I need an invoice with fiscal value", and who it is for. Never ticked for
 * the shopper: a company profile fills the details in, it does not ask.
 */
export function FiscalInvoiceFields({ isAuthenticated }: { isAuthenticated: boolean }) {
  const t = useTranslations("fiscalInvoiceRequest");
  const form = useFormContext<CheckoutFormData>();
  const requested = form.watch("fiscalInvoice");

  const fillFromProfile = async () => {
    const res = await fetch("/api/user/customer-profile").catch(() => null);
    const json = res?.ok ? await res.json().catch(() => null) : null;
    const profile = json?.data?.profile as Partial<AccountProfileFormValues> | undefined;
    if (profile?.accountType !== "company" || !profile.company) return;
    // Both or neither: a number typed meanwhile must not get this name.
    if (form.getValues("fiscalTaxId") || form.getValues("fiscalLegalName")) return;
    form.setValue("fiscalTaxId", profile.company.rnc, { shouldDirty: true });
    form.setValue("fiscalLegalName", profile.company.legalName, { shouldDirty: true });
  };

  return (
    <section className="space-y-3">
      <h2 className="text-lg font-semibold">{t("title")}</h2>
      <FormField
        control={form.control}
        name="fiscalInvoice"
        render={({ field }) => (
          <FormItem className="flex items-start gap-3 rounded-lg border px-4 py-3">
            <FormControl>
              <Checkbox
                checked={field.value}
                onCheckedChange={(checked) => {
                  field.onChange(checked === true);
                  if (checked === true && isAuthenticated) void fillFromProfile();
                }}
                className="mt-0.5"
              />
            </FormControl>
            <FormLabel className="cursor-pointer text-sm font-normal leading-5">
              {t("request")}
            </FormLabel>
          </FormItem>
        )}
      />
      {requested ? (
        <>
          <div className="grid gap-3 sm:grid-cols-2">
            <FormField
              control={form.control}
              name="fiscalTaxId"
              render={({ field }) => (
                <FormItem>
                  <FormLabel>{t("taxId")}</FormLabel>
                  <FormControl>
                    <Input {...field} inputMode="numeric" autoComplete="off" maxLength={30} />
                  </FormControl>
                  <FormMessage />
                </FormItem>
              )}
            />
            <FormField
              control={form.control}
              name="fiscalLegalName"
              render={({ field }) => (
                <FormItem>
                  <FormLabel>{t("legalName")}</FormLabel>
                  <FormControl>
                    <Input {...field} autoComplete="organization" maxLength={150} />
                  </FormControl>
                  <FormMessage />
                </FormItem>
              )}
            />
          </div>
          <p className="text-sm text-muted-foreground">{t("hint")}</p>
        </>
      ) : null}
    </section>
  );
}
