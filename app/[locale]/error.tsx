"use client";

import * as React from "react";
import { useParams } from "next/navigation";
import { usePathname } from "@/hooks/use-locale-navigation";
import { useTranslations } from "next-intl";
import {
  claimAutomaticReload,
  isStaleDeploymentError,
} from "@/lib/monitoring/stale-deployment";
import { ErrorFallback } from "@/components/errors/error-fallback";

export default function Error({
  error,
  retry,
}: {
  error: Error & { digest?: string };
  retry: () => void;
}) {
  const t = useTranslations();
  const params = useParams();
  const pathname = usePathname();
  const locale = typeof params?.locale === "string" ? params.locale : "en";

  const shouldHardReload = isStaleDeploymentError(error);

  React.useEffect(() => {
    if (!shouldHardReload) return;
    let storage: Storage;
    try {
      storage = window.sessionStorage;
    } catch {
      return;
    }
    if (claimAutomaticReload(storage, pathname)) window.location.reload();
  }, [pathname, shouldHardReload]);

  return (
    <ErrorFallback
      title={t("errors.serverError")}
      description={t("errors.serverErrorDescription")}
      homeLabel={t("common.home")}
      retryLabel={t("common.tryAgain")}
      homeHref="/"
      error={error}
      onRetry={() => {
        if (shouldHardReload) {
          window.location.reload();
          return;
        }
        // Not `reset()`: that re-renders the same failed response, while
        // `retry()` asks the server for the page again.
        retry();
      }}
      locale={locale}
      route={pathname}
    />
  );
}
