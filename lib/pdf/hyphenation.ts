/** Longer than any word a document prints: an email, a web address, a code. */
const LONGEST_WORD = 24;

/**
 * Where a word may be split across lines. @react-pdf hyphenates with English
 * rules, which cut Spanish labels in the wrong place ("vencimien-to"), so a
 * word stays whole. Register it with `Font.registerHyphenationCallback`, which
 * applies to every document the process renders. Only text too long for a
 * column may still be cut.
 */
export function splitWord(word: string): string[] {
  if (word.length <= LONGEST_WORD) return [word];
  return word.match(/.{1,8}/gsu) ?? [word];
}
