import esOffice from "./es.office.json";
import esStore from "./es.store.json";
import { translatePhrase, type Phrase, type PhraseCatalogue } from "./translate";

/**
 * Text of the dashboards (admin, vendor, staff, POS). Kept apart from the
 * store's so shoppers never download it.
 */
const OFFICE_CATALOGUES: Readonly<Record<string, readonly PhraseCatalogue[]>> = {
  es: [esOffice, esStore],
};

export function officePhraseFor(locale: string): Phrase {
  const catalogues = OFFICE_CATALOGUES[locale] ?? [];
  return (english, values) => translatePhrase(english, catalogues, values);
}
