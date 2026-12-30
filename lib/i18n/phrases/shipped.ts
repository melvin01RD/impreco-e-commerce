import esShipped from "./es.shipped.json";
import type { PhraseCatalogue } from "./translate";

/**
 * The words the template ships as store content: the menus, the footer's
 * columns, the policy pages, the home page's headings. They live in the
 * store's settings, where the merchant may replace them, so they are
 * translated where they are SHOWN and never where they are edited: an exact
 * match with the shipped English reads in the shopper's language, and anything
 * the merchant wrote stays as written.
 *
 * A catalogue of its own: the interface catalogues hold words ("Phone") that
 * may also be the name of a merchant's product.
 */
const SHIPPED: Readonly<Record<string, PhraseCatalogue>> = { es: esShipped };

/**
 * Headings drawn in two tones are stored as two fields. They are translated
 * as a pair, because Spanish orders the words differently.
 */
const SPLIT_HEADINGS: Readonly<
  Record<string, Readonly<Record<string, readonly [string, string]>>>
> = {
  es: {
    "Top|Collections": ["Colecciones", "principales"],
    "Find|Products": ["Encuentra", "productos"],
    "Shop by|Categories": ["Compra por", "categorías"],
    "Shop by|Category": ["Compra por", "categoría"],
    "Best|Selling": ["Los más", "vendidos"],
    "Best|Sellers": ["Los más", "vendidos"],
  },
};

/** Identifiers and links: never words for the reader. */
const NOT_COPY =
  /^(_?id|type|kind|icon|slug|source|location|variant|key|.*[hH]andle|.*[hH]ref|.*[uU]rl|.*[iI]mage|.*Id|.*Path|.*Color)$/;

function translateText(text: string, catalogue: PhraseCatalogue): string {
  if (Object.hasOwn(catalogue, text)) return catalogue[text];
  // A page whose body was rewritten under the title it shipped with.
  return text.replace(/^<h2>([^<]+)<\/h2>/, (heading, title: string) =>
    Object.hasOwn(catalogue, title) ? `<h2>${catalogue[title]}</h2>` : heading,
  );
}

function walk(value: unknown, catalogue: PhraseCatalogue, locale: string): unknown {
  if (typeof value === "string") return translateText(value, catalogue);
  if (Array.isArray(value)) return value.map((item) => walk(item, catalogue, locale));
  if (value && typeof value === "object") {
    const prototype = Object.getPrototypeOf(value);
    if (prototype !== Object.prototype && prototype !== null) return value;
    const { title, accent } = value as { title?: unknown; accent?: unknown };
    const pair = SPLIT_HEADINGS[locale]?.[`${title}|${accent}`];
    if (pair) return { ...value, title: pair[0], accent: pair[1] };
    return Object.fromEntries(
      Object.entries(value).map(([key, entry]) => [
        key,
        typeof entry === "string" && NOT_COPY.test(key) ? entry : walk(entry, catalogue, locale),
      ]),
    );
  }
  return value;
}

/** `content` with the template's own wording in `locale`. */
export function localizeShippedCopy<T>(content: T, locale: string | undefined): T {
  const catalogue =
    locale && Object.hasOwn(SHIPPED, locale) ? SHIPPED[locale] : undefined;
  return catalogue ? (walk(content, catalogue, locale!) as T) : content;
}
