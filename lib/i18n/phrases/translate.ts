/**
 * Interface text written in English in the source, in the reader's language.
 *
 * `locales/*.json` translates messages by key. Many screens write their text
 * straight in the code instead, so a store running in Spanish still showed it
 * in English. Here the English sentence itself is the key: a catalogue maps it
 * to its translation, and a sentence with no entry — or a language with no
 * catalogue — keeps the English one.
 *
 * Pure and free of server imports, so the server and the browser agree.
 */
export type PhraseValues = Record<string, string | number | null | undefined>;
export type PhraseCatalogue = Readonly<Record<string, string>>;

/** Translates one English phrase, filling its `{name}` placeholders. */
export type Phrase = (english: string, values?: PhraseValues) => string;

/** Fills `{name}` placeholders. A name with no value stays as written. */
export function fillPhrase(text: string, values?: PhraseValues): string {
  if (!values) return text;
  return text.replace(/\{(\w+)\}/g, (token, name: string) =>
    Object.hasOwn(values, name) ? String(values[name] ?? "") : token,
  );
}

/** The translation of `english`, from the first catalogue that has it. */
export function translatePhrase(
  english: string,
  catalogues: readonly PhraseCatalogue[],
  values?: PhraseValues,
): string {
  for (const catalogue of catalogues) {
    if (Object.hasOwn(catalogue, english)) {
      return fillPhrase(catalogue[english], values);
    }
  }
  return fillPhrase(english, values);
}
