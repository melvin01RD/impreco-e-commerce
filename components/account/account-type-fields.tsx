"use client";

import { useFormContext } from "react-hook-form";
import { useTranslations } from "next-intl";
import { Input } from "@/components/ui/input";
import {
  FormControl,
  FormDescription,
  FormField,
  FormItem,
  FormLabel,
  FormMessage,
} from "@/components/ui/form";
import { RadioGroup, RadioGroupItem } from "@/components/ui/radio-group";
import { cn } from "@/lib/utils";
import {
  ACCOUNT_TYPES,
  createCompanyProfileSchema,
  type AccountProfileFormValues,
} from "@/lib/validations/company-profile";

/** The company schema with its messages in the visitor's language. */
export function useCompanyProfileSchema() {
  const t = useTranslations("companyProfile");
  return createCompanyProfileSchema({
    legalNameRequired: t("legalNameRequired"),
    rncInvalid: t("rncInvalid"),
    emailInvalid: t("emailInvalid"),
    addressRequired: t("addressRequired"),
    tooLong: t("tooLong"),
  });
}

/**
 * Individual or company, and the company's details when it is one. Shared by
 * the register form and the account's profile page: any form around it holds
 * `accountType` and `company` at its top level.
 */
export function AccountTypeFields({ disabled }: { disabled?: boolean }) {
  const t = useTranslations("companyProfile");
  const { control, watch } = useFormContext<AccountProfileFormValues>();
  const isCompany = watch("accountType") === "company";

  return (
    <>
      <FormField
        control={control}
        name="accountType"
        render={({ field }) => (
          <FormItem>
            <FormLabel>{t("accountType")}</FormLabel>
            <FormControl>
              <RadioGroup
                value={field.value}
                onValueChange={field.onChange}
                disabled={disabled}
                aria-label={t("accountType")}
                className="grid-cols-2"
              >
                {ACCOUNT_TYPES.map((type) => (
                  <label
                    key={type}
                    className={cn(
                      "flex min-h-11 cursor-pointer items-center gap-2 rounded-md border px-3 py-2 text-sm transition-colors",
                      field.value === type && "border-primary bg-primary/5",
                    )}
                  >
                    <RadioGroupItem value={type} />
                    {t(type)}
                  </label>
                ))}
              </RadioGroup>
            </FormControl>
            <FormMessage />
          </FormItem>
        )}
      />

      {isCompany && (
        <>
          <FormField
            control={control}
            name="company.legalName"
            render={({ field }) => (
              <FormItem>
                <FormLabel>{t("legalName")}</FormLabel>
                <FormControl>
                  <Input {...field} autoComplete="organization" disabled={disabled} />
                </FormControl>
                <FormMessage />
              </FormItem>
            )}
          />
          <FormField
            control={control}
            name="company.rnc"
            render={({ field }) => (
              <FormItem>
                <FormLabel>{t("rnc")}</FormLabel>
                <FormControl>
                  <Input
                    {...field}
                    inputMode="numeric"
                    autoComplete="off"
                    placeholder="000000000"
                    disabled={disabled}
                  />
                </FormControl>
                <FormMessage />
              </FormItem>
            )}
          />
          <FormField
            control={control}
            name="company.email"
            render={({ field }) => (
              <FormItem>
                <FormLabel>{t("email")}</FormLabel>
                <FormControl>
                  <Input {...field} type="email" autoComplete="off" disabled={disabled} />
                </FormControl>
                <FormDescription>{t("emailHint")}</FormDescription>
                <FormMessage />
              </FormItem>
            )}
          />
          <FormField
            control={control}
            name="company.address"
            render={({ field }) => (
              <FormItem>
                <FormLabel>{t("address")}</FormLabel>
                <FormControl>
                  <Input
                    {...field}
                    autoComplete="street-address"
                    maxLength={100}
                    disabled={disabled}
                  />
                </FormControl>
                <FormMessage />
              </FormItem>
            )}
          />
        </>
      )}
    </>
  );
}
