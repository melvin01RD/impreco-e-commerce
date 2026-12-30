/**
 * The language dates and numbers are written in, for code that has no locale
 * at hand: a formatting helper outside a component, an email, a notification.
 *
 * In the browser it is the page's own `<html lang>`, not the browser's
 * language: an English browser in a Spanish store reads Spanish dates. On the
 * server it is the last one noted — by the settings read, which is the store's
 * language, and by the page being rendered.
 *
 * English stays `undefined`, the runtime's default, as it always was.
 */
const KEY = Symbol.for("app.readerLocale");
type Store = { [KEY]?: string };

/** The regional variant a language is formatted in here: 1,234.50 and not 1.234,50. */
const REGIONAL: Readonly<Record<string, string>> = { es: "es-DO" };

export function noteReaderLocale(language: string | null | undefined): void {
  if (typeof document !== "undefined") return;
  // On `globalThis`: server components and server-rendered client components
  // are bundled apart and would each hold a variable of their own.
  (globalThis as Store)[KEY] = language?.trim().toLowerCase() || undefined;
}

export function readerLanguage(): string {
  const language =
    typeof document === "undefined"
      ? (globalThis as Store)[KEY]
      : document.documentElement.lang;
  return language?.split("-")[0] || "en";
}

export function readerLocale(): string | undefined {
  const language = readerLanguage();
  return language === "en" ? undefined : regionalLocale(language);
}

export function regionalLocale(locale: string): string {
  return REGIONAL[locale] ?? locale;
}
