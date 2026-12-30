"use client";

import { useState } from "react";
import { useForm, type Resolver } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { useTranslations } from "next-intl";
import { Loader2 } from "lucide-react";
import * as z from "zod";
import {
  AccountTypeFields,
  useCompanyProfileSchema,
} from "@/components/account/account-type-fields";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Form } from "@/components/ui/form";
import { toast } from "@/components/ui/toast-notification";
import { useSuspenseResource } from "@/hooks/use-suspense-resource";
import {
  EMPTY_COMPANY_PROFILE,
  type AccountProfileFormValues,
  type AccountProfileInput,
} from "@/lib/validations/company-profile";

interface AccountTypeResponse {
  profile?: Partial<AccountProfileFormValues>;
}

/**
 * Who the customer buys as, on their profile page. Also where someone who came
 * in through Google, Facebook or the checkout, which never ask, says they are
 * a company. Suspends: render it inside `<ClientSuspense>`.
 */
export function AccountTypeCard({ disabled }: { disabled?: boolean }) {
  const t = useTranslations();
  const { data, mutate } = useSuspenseResource<AccountTypeResponse>(
    "/api/user/customer-profile",
  );
  const [saving, setSaving] = useState(false);
  const companySchema = useCompanyProfileSchema();
  const schema = z.discriminatedUnion("accountType", [
    z.object({ accountType: z.literal("individual") }),
    z.object({ accountType: z.literal("company"), company: companySchema }),
  ]);

  const form = useForm<AccountProfileFormValues>({
    resolver: zodResolver(schema) as unknown as Resolver<AccountProfileFormValues>,
    defaultValues: {
      accountType: data?.profile?.accountType ?? "individual",
      company: { ...EMPTY_COMPANY_PROFILE, ...data?.profile?.company },
    },
  });

  // A failed load must not look like "individual": saving it would erase the
  // company on file.
  if (!data?.profile) return null;

  const onSubmit = async (values: AccountProfileFormValues) => {
    const accountProfile: AccountProfileInput =
      values.accountType === "company"
        ? { accountType: "company", company: values.company }
        : { accountType: "individual" };
    setSaving(true);
    try {
      const res = await fetch("/api/user/customer-profile", {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ accountProfile }),
      });
      const json = await res.json().catch(() => null);
      if (!res.ok || !json?.success) {
        throw new Error(json?.message || t("common.error"));
      }
      const company =
        accountProfile.accountType === "company"
          ? accountProfile.company
          : undefined;
      mutate((current) => ({
        ...current,
        profile: {
          ...current.profile,
          accountType: accountProfile.accountType,
          company,
        },
      }));
      form.reset({
        accountType: accountProfile.accountType,
        company: company ?? EMPTY_COMPANY_PROFILE,
      });
      toast.success(t("common.saved"));
    } catch (error) {
      toast.error(error instanceof Error ? error.message : t("common.error"));
    } finally {
      setSaving(false);
    }
  };

  return (
    <Card className="shadow-sm">
      <CardHeader>
        <CardTitle>{t("companyProfile.title")}</CardTitle>
      </CardHeader>
      <CardContent>
        <Form {...form}>
          <form onSubmit={form.handleSubmit(onSubmit)} className="space-y-4">
            <AccountTypeFields disabled={disabled || saving} />
            {form.formState.isDirty && (
              <div className="flex justify-end">
                <Button
                  type="submit"
                  disabled={disabled || saving}
                  className="h-11 w-full lg:w-auto"
                >
                  {saving && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}
                  {t("profile.saveChanges")}
                </Button>
              </div>
            )}
          </form>
        </Form>
      </CardContent>
    </Card>
  );
}
