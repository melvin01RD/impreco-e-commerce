"use client";

import { useEffect, useRef, useState } from "react";
import { useLocale, useTranslations } from "next-intl";
import { CheckCircle2, Copy, FileCheck2, Landmark, Loader2, Upload } from "lucide-react";
import { Button } from "@/components/ui/button";
import { toast } from "@/components/ui/toast-notification";
import { formatCurrency } from "@/lib/intl/money";
import {
  BANK_RECEIPT_ACCEPT,
  BANK_RECEIPT_MAX_SIZE_MB,
} from "@/lib/payments/bank-transfer";
import type { BankTransferView } from "@/lib/orders/bank-transfer-order";

/**
 * Where to send an order's transfer, by when, and the receipt for it.
 *
 * The same panel on the order's confirmation, on its account page and behind
 * the emailed link. A guest passes the link's `token`; a signed-in shopper is
 * recognised by their session.
 */
export function BankTransferPanel({
  orderId,
  token,
  initialView,
  onReceiptUploaded,
}: {
  orderId: string;
  token?: string;
  initialView?: BankTransferView;
  onReceiptUploaded?: () => void;
}) {
  const t = useTranslations("bankTransfer");
  const locale = useLocale();
  const [view, setView] = useState<BankTransferView | null>(initialView ?? null);
  const [loadFailed, setLoadFailed] = useState(false);
  const [isUploading, setIsUploading] = useState(false);
  const inputRef = useRef<HTMLInputElement>(null);

  const url = `/api/orders/${orderId}/bank-transfer${
    token ? `?token=${encodeURIComponent(token)}` : ""
  }`;

  useEffect(() => {
    if (initialView) return;
    let active = true;
    fetch(url)
      .then((res) => res.json())
      .then((json) => {
        if (!active) return;
        if (json?.success) setView(json.data);
        else setLoadFailed(true);
      })
      .catch(() => active && setLoadFailed(true));
    return () => {
      active = false;
    };
  }, [url, initialView]);

  if (loadFailed) {
    return (
      <p className="rounded-lg border p-4 text-sm text-muted-foreground">
        {t("loadFailed")}
      </p>
    );
  }
  if (!view) {
    return (
      <div className="flex justify-center rounded-lg border p-6">
        <Loader2 className="h-5 w-5 animate-spin text-muted-foreground" />
      </div>
    );
  }
  if (view.state !== "awaiting") {
    return (
      <p className="flex items-center gap-2 rounded-lg border p-4 text-sm">
        <CheckCircle2 className="h-4 w-4 shrink-0" aria-hidden />
        {t(view.state === "paid" ? "alreadyPaid" : "cancelled")}
      </p>
    );
  }

  const upload = async (file: File) => {
    if (file.size > BANK_RECEIPT_MAX_SIZE_MB * 1024 * 1024) {
      toast.error(t("fileTooLarge", { size: BANK_RECEIPT_MAX_SIZE_MB }));
      return;
    }
    setIsUploading(true);
    try {
      const body = new FormData();
      body.set("file", file);
      const res = await fetch(url, { method: "POST", body });
      const json = await res.json().catch(() => null);
      if (!res.ok || !json?.success) throw new Error(json?.message);
      setView(json.data);
      toast.success(t("receiptSent"));
      onReceiptUploaded?.();
    } catch (error) {
      console.error("Failed to upload a transfer receipt:", error);
      toast.error(t("receiptFailed"));
    } finally {
      setIsUploading(false);
    }
  };

  const copy = async (value: string) => {
    try {
      await navigator.clipboard.writeText(value);
      toast.success(t("copied"));
    } catch {
      toast.error(t("copyFailed"));
    }
  };

  return (
    <section className="space-y-4 rounded-lg border bg-card p-4 text-left sm:p-5">
      <div className="flex items-start gap-3">
        <div className="rounded-lg bg-primary/10 p-2">
          <Landmark className="h-5 w-5 text-primary" aria-hidden />
        </div>
        <div className="min-w-0">
          <h2 className="font-semibold">{t("title")}</h2>
          <p className="text-sm text-muted-foreground">{t("intro")}</p>
        </div>
      </div>

      <dl className="grid gap-3 rounded-md bg-muted/50 p-3 text-sm sm:grid-cols-2">
        <div>
          <dt className="text-muted-foreground">{t("amount")}</dt>
          <dd className="text-base font-semibold">
            {formatCurrency(view.amount, view.currency, locale)}
          </dd>
        </div>
        <div>
          <dt className="text-muted-foreground">{t("reference")}</dt>
          <dd className="text-base font-semibold">{view.orderNumber}</dd>
        </div>
      </dl>

      {view.accounts.length === 0 ? (
        <p className="text-sm">{t("noAccounts")}</p>
      ) : (
        <ul className="space-y-3">
          {view.accounts.map((account) => (
            <li
              key={`${account.bankName}-${account.accountNumber}`}
              className="flex items-start justify-between gap-3 rounded-md border p-3 text-sm"
            >
              <div className="min-w-0 space-y-0.5">
                <p className="font-medium">
                  {account.bankName} · {t(`accountTypes.${account.accountType}`)}
                </p>
                <p className="break-all font-mono text-base">{account.accountNumber}</p>
                <p className="text-muted-foreground">{account.holderName}</p>
                {account.holderId ? (
                  <p className="text-muted-foreground">
                    {t("holderId")}: {account.holderId}
                  </p>
                ) : null}
              </div>
              <Button
                type="button"
                variant="ghost"
                size="icon"
                onClick={() => copy(account.accountNumber)}
                aria-label={t("copyAccount", { bank: account.bankName })}
              >
                <Copy className="h-4 w-4" />
              </Button>
            </li>
          ))}
        </ul>
      )}

      {view.instructions ? (
        <p className="whitespace-pre-wrap text-sm">{view.instructions}</p>
      ) : null}

      <div className="space-y-2 border-t pt-4">
        {view.receipt ? (
          <p className="flex items-start gap-2 text-sm">
            <FileCheck2 className="mt-0.5 h-4 w-4 shrink-0 text-primary" aria-hidden />
            <span className="min-w-0 break-words">
              {t("receiptReview", { filename: view.receipt.filename })}
            </span>
          </p>
        ) : (
          <p className="text-sm text-muted-foreground">
            {view.dueAt
              ? t(view.canUploadReceipt ? "dueAt" : "dueAtNoReceipt", {
                  date: new Date(view.dueAt).toLocaleString(locale, {
                    dateStyle: "long",
                    timeStyle: "short",
                  }),
                })
              : t(view.canUploadReceipt ? "receiptHint" : "orderReceivedHint")}
          </p>
        )}
        {view.canUploadReceipt ? (
          <>
            <input
              ref={inputRef}
              type="file"
              accept={BANK_RECEIPT_ACCEPT}
              className="sr-only"
              aria-label={t("uploadReceipt")}
              tabIndex={-1}
              onChange={(event) => {
                const file = event.target.files?.[0];
                event.target.value = "";
                if (file) void upload(file);
              }}
            />
            <Button
              type="button"
              variant={view.receipt ? "outline" : "default"}
              className="w-full sm:w-auto"
              disabled={isUploading}
              onClick={() => inputRef.current?.click()}
            >
              {isUploading ? (
                <Loader2 className="mr-2 h-4 w-4 animate-spin" />
              ) : (
                <Upload className="mr-2 h-4 w-4" />
              )}
              {t(view.receipt ? "replaceReceipt" : "uploadReceipt")}
            </Button>
            <p className="text-xs text-muted-foreground">
              {t("fileHint", { size: BANK_RECEIPT_MAX_SIZE_MB })}
            </p>
          </>
        ) : null}
      </div>
    </section>
  );
}
