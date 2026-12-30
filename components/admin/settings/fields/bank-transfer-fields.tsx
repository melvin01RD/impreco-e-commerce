"use client";

import { useTranslations } from "next-intl";
import { Plus, Trash2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { NumberInput } from "@/components/ui/number-input";
import { Textarea } from "@/components/ui/textarea";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import {
  BANK_ACCOUNT_TYPES,
  MAX_BANK_ACCOUNTS,
  MAX_BANK_INSTRUCTIONS,
  MAX_BANK_TRANSFER_EXPIRY_HOURS,
  bankTransferExpiryHours,
  type BankTransferAccount,
  type BankTransferSettings,
} from "@/lib/payments/bank-transfer";

const EMPTY_ACCOUNT: BankTransferAccount = {
  bankName: "",
  accountType: "checking",
  accountNumber: "",
  holderName: "",
};

const TEXT_FIELDS = ["bankName", "accountNumber", "holderName", "holderId"] as const;

/** The store's bank accounts and the terms a transfer is paid under. */
export function BankTransferFields({
  value,
  onChange,
}: {
  value: BankTransferSettings | undefined;
  onChange: (key: keyof BankTransferSettings, value: unknown) => void;
}) {
  const t = useTranslations("bankTransfer");
  const accounts = value?.accounts ?? [];
  const setAccount = (index: number, patch: Partial<BankTransferAccount>) =>
    onChange(
      "accounts",
      accounts.map((account, i) => (i === index ? { ...account, ...patch } : account)),
    );

  return (
    <>
      {accounts.map((account, index) => (
        <fieldset key={index} className="space-y-4 rounded-md border p-4">
          <div className="flex items-center justify-between">
            <legend className="text-sm font-medium">
              {t("settings.account", { number: index + 1 })}
            </legend>
            <Button
              type="button"
              variant="ghost"
              size="icon"
              aria-label={t("settings.removeAccount", { number: index + 1 })}
              onClick={() => onChange("accounts", accounts.filter((_, i) => i !== index))}
            >
              <Trash2 className="h-4 w-4" />
            </Button>
          </div>
          <div className="grid gap-4 md:grid-cols-2">
            {TEXT_FIELDS.map((field) => (
              <div key={field} className="space-y-2">
                <Label htmlFor={`bank-${index}-${field}`}>{t(`settings.${field}`)}</Label>
                <Input
                  id={`bank-${index}-${field}`}
                  value={account[field] ?? ""}
                  maxLength={120}
                  autoComplete="off"
                  onChange={(event) => setAccount(index, { [field]: event.target.value })}
                />
              </div>
            ))}
            <div className="space-y-2">
              <Label htmlFor={`bank-${index}-type`}>{t("settings.accountType")}</Label>
              <Select
                value={account.accountType}
                onValueChange={(accountType) =>
                  setAccount(index, {
                    accountType: accountType as BankTransferAccount["accountType"],
                  })
                }
              >
                <SelectTrigger id={`bank-${index}-type`} className="w-full">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {BANK_ACCOUNT_TYPES.map((type) => (
                    <SelectItem key={type} value={type}>
                      {t(`accountTypes.${type}`)}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
          </div>
        </fieldset>
      ))}
      <Button
        type="button"
        variant="outline"
        size="sm"
        disabled={accounts.length >= MAX_BANK_ACCOUNTS}
        onClick={() => onChange("accounts", [...accounts, EMPTY_ACCOUNT])}
      >
        <Plus className="mr-2 h-4 w-4" />
        {t("settings.addAccount")}
      </Button>

      <div className="space-y-2">
        <Label htmlFor="bankTransferInstructions">{t("settings.instructions")}</Label>
        <Textarea
          id="bankTransferInstructions"
          rows={3}
          maxLength={MAX_BANK_INSTRUCTIONS}
          value={value?.instructions ?? ""}
          placeholder={t("settings.instructionsPlaceholder")}
          onChange={(event) => onChange("instructions", event.target.value)}
        />
      </div>
      <div className="space-y-2 md:max-w-xs">
        <Label htmlFor="bankTransferHours">{t("settings.expiryHours")}</Label>
        <NumberInput
          id="bankTransferHours"
          min={0}
          max={MAX_BANK_TRANSFER_EXPIRY_HOURS}
          value={bankTransferExpiryHours(value)}
          whenEmpty={0}
          onValueChange={(next) => onChange("expiryHours", next ?? 0)}
        />
      </div>
      <p className="text-xs text-muted-foreground">{t("settings.expiryHint")}</p>
    </>
  );
}
