import "server-only";
import { locale as rootLocale } from "next/root-params";
import { officePhraseFor } from "./office";
import { storePhraseFor } from "./store";

/**
 * The phrase translators for server components that were not handed a locale.
 *
 * From the route's root param and not next-intl's `getLocale`, which reads the
 * request when it runs before the layout has set the locale — and that would
 * turn a cached page (the home page, a product) into a per-request one.
 */
const pageLocale = async () => String((await rootLocale()) ?? "");

export const getStorePhrase = async () => storePhraseFor(await pageLocale());
export const getOfficePhrase = async () => officePhraseFor(await pageLocale());
