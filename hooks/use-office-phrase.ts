import { useMemo } from "react";
import { useLocale } from "next-intl";
import { officePhraseFor } from "@/lib/i18n/phrases/office";

/** `tp("Save")`: see lib/i18n/phrases/translate.ts. Stable per language. */
export function useOfficePhrase() {
  const locale = useLocale();
  return useMemo(() => officePhraseFor(locale), [locale]);
}
