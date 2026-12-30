import { useMemo } from "react";
import { useLocale } from "next-intl";
import { storePhraseFor } from "@/lib/i18n/phrases/store";

/** `tp("Save")`: see lib/i18n/phrases/translate.ts. Stable per language. */
export function useStorePhrase() {
  const locale = useLocale();
  return useMemo(() => storePhraseFor(locale), [locale]);
}
