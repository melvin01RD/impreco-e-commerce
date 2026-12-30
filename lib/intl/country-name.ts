import { countryCodeForValue } from "./country-availability";
import { readerLanguage } from "./reader-locale";

/**
 * A stored country — a code, or the English name checkout saves — as the
 * reader's language calls it. For display only: rates, zones and saved
 * addresses match on the stored value.
 */
export function countryNameForReader(
  value: string | null | undefined,
  language = readerLanguage(),
): string {
  const stored = value?.trim() ?? "";
  const code = language === "en" ? undefined : countryCodeForValue(stored);
  if (!code) return stored;
  try {
    return new Intl.DisplayNames([language], { type: "region" }).of(code) ?? stored;
  } catch {
    return stored;
  }
}
