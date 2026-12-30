import esStore from "./es.store.json";
import { translatePhrase, type Phrase, type PhraseCatalogue } from "./translate";

/** Text a shopper sees, and the components the dashboards share with the store. */
const STORE_CATALOGUES: Readonly<Record<string, readonly PhraseCatalogue[]>> = {
  es: [esStore],
};

export function storePhraseFor(locale: string): Phrase {
  const catalogues = STORE_CATALOGUES[locale] ?? [];
  return (english, values) => translatePhrase(english, catalogues, values);
}
