import {
  format as formatPattern,
  formatDistanceToNow as distanceToNow,
  type Locale,
} from "date-fns";
import { es } from "date-fns/locale/es";
import { readerLanguage } from "./reader-locale";

/** date-fns' `format` and `formatDistanceToNow`, in the reader's language. */
const LANGUAGES: Readonly<
  Record<string, { locale: Locale; patterns: Readonly<Record<string, string>> }>
> = {
  es: {
    locale: es,
    // The day goes before the month, which no translation of the words fixes.
    patterns: {
      "MMM d, yyyy": "d MMM yyyy",
      "MMM d, yyyy h:mm a": "d MMM yyyy, h:mm a",
      "MMM d, yyyy 'at' h:mm a": "d MMM yyyy, h:mm a",
      "MMMM d, yyyy": "d 'de' MMMM 'de' yyyy",
      "MMMM d, yyyy, h:mm a": "d 'de' MMMM 'de' yyyy, h:mm a",
      "MMMM d, yyyy 'at' h:mm a": "d 'de' MMMM 'de' yyyy, h:mm a",
    },
  },
};

export function format(date: Date | number | string, pattern: string): string {
  const language = LANGUAGES[readerLanguage()];
  if (!language) return formatPattern(date, pattern);
  return formatPattern(date, language.patterns[pattern] ?? pattern, {
    locale: language.locale,
  });
}

export function formatDistanceToNow(
  date: Date | number | string,
  options?: { addSuffix?: boolean },
): string {
  return distanceToNow(date, {
    ...options,
    locale: LANGUAGES[readerLanguage()]?.locale,
  });
}
