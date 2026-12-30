import type { useTranslations } from "next-intl";
import type { Phrase } from "@/lib/i18n/phrases/translate";

type Translator = ReturnType<typeof useTranslations>;

/**
 * next-intl lookup that prints the shipped English copy instead of the raw key
 * when a locale — or `en` itself — is missing the message. Shared by the home
 * page builder shell and the section editor it code-splits away, which would
 * otherwise carry a byte-identical copy of this closure each.
 *
 * `phrase` (from `useOfficePhrase`) puts that English copy in the reader's
 * language: section names and hints are looked up under computed keys, so no
 * locale file lists them all.
 */
export function createTSafe(t: Translator, phrase?: Phrase) {
  return (
    key: string,
    fallback: string,
    values?: Record<string, string | number>,
  ) => {
    const shipped = () => (phrase ? phrase(fallback, values) : fallback);
    try {
      const translate = t as unknown as (
        k: string,
        v?: Record<string, string | number>,
      ) => string;
      const result = translate(key, values);
      return typeof result === "string" && result !== key ? result : shipped();
    } catch {
      return shipped();
    }
  };
}

export type TSafe = ReturnType<typeof createTSafe>;
