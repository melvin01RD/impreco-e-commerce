import esEmail from "./es.email.json";
import esOffice from "./es.office.json";
import esServer from "./es.server.json";
import esStore from "./es.store.json";
import { fillPhrase, type PhraseCatalogue } from "./translate";

/**
 * Sentences the server composes and then hands on as finished text: an API
 * error, a notification, a line in an order's history, a paragraph of an
 * email. By the time one reaches the reader its values are filled in, so it is
 * recognised by its shape — `Order #{orderNumber} cancelled` — and the values
 * it carries are put into the translation.
 *
 * A sentence nobody wrote an entry for comes back untouched, which is also
 * what happens to anything a person typed. Large, so for the server only.
 */
export type MessageTranslator = (text: string) => string;

interface Pattern {
  regex: RegExp;
  names: string[];
  translation: string;
}

interface Matcher {
  exact: ReadonlyArray<PhraseCatalogue>;
  patterns: Pattern[];
}

const PLACEHOLDER = /\{(\w+)\}/g;

/**
 * Values the code picks from a fixed list of its own words. Every other value
 * may be a product's or a person's name, and is only translated when it is a
 * whole sentence.
 */
const WORD_VALUES =
  /^(status\d?|currentStatus|nextStatus|newStatus|currentSubStatus|resource|section|role|oldRole|newRole|roleLabel|noun|kind|what|why|reason|outcome|field|missing|decision|statusTitle|banWord|customers|many|more|it|s|sale|lifetime|mode|refundText|creditText|refundLine|approvedLead)$/;

function escapeRegExp(text: string) {
  return text.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

function compile(english: string, translation: string): Pattern {
  const names: string[] = [];
  let source = "";
  let last = 0;
  for (const match of english.matchAll(PLACEHOLDER)) {
    source += escapeRegExp(english.slice(last, match.index)) + "([\\s\\S]*?)";
    names.push(match[1]);
    last = match.index + match[0].length;
  }
  source += escapeRegExp(english.slice(last));
  return { regex: new RegExp(`^${source}$`), names, translation };
}

function buildMatcher(
  composed: readonly PhraseCatalogue[],
  exact: readonly PhraseCatalogue[],
): Matcher {
  const literalLength = (text: string) => text.replace(PLACEHOLDER, "").length;
  const patterns = composed
    .flatMap((catalogue) => Object.entries(catalogue))
    .filter(([english]) => /\{\w+\}/.test(english))
    // The most specific shape first: `Order {n} payment` before `Order {n}`.
    .sort(([a], [b]) => literalLength(b) - literalLength(a))
    .map(([english, translation]) => compile(english, translation));
  return { exact, patterns };
}

const BUILDERS: Readonly<
  Record<string, { messages: () => Matcher; email: () => Matcher }>
> = {
  es: {
    messages: () =>
      buildMatcher([esServer, esEmail], [esServer, esEmail, esOffice, esStore]),
    email: () => buildMatcher([esEmail], [esEmail]),
  },
};

const matchers = new Map<string, Matcher>();

function matcherFor(locale: string, kind: "messages" | "email") {
  const key = `${kind}:${locale}`;
  let matcher = matchers.get(key);
  if (!matcher) {
    const build = Object.hasOwn(BUILDERS, locale) ? BUILDERS[locale] : undefined;
    if (!build) return null;
    matcher = build[kind]();
    matchers.set(key, matcher);
  }
  return matcher;
}

function translate(text: string, matcher: Matcher, depth = 0): string {
  const trimmed = text.trim();
  if (!trimmed) return text;
  const put = (translated: string) =>
    text === trimmed ? translated : text.replace(trimmed, () => translated);

  for (const catalogue of matcher.exact) {
    if (Object.hasOwn(catalogue, trimmed)) return put(catalogue[trimmed]);
  }
  for (const pattern of matcher.patterns) {
    const match = pattern.regex.exec(trimmed);
    if (!match) continue;
    const values: Record<string, string> = {};
    pattern.names.forEach((name, index) => {
      const value = match[index + 1];
      const own =
        depth < 3 &&
        (WORD_VALUES.test(name) || value.trim().split(/\s+/).length > 3);
      values[name] = own ? translate(value, matcher, depth + 1) : value;
    });
    return put(fillPhrase(pattern.translation, values));
  }
  return text;
}

/** Translates finished server text into `locale`; identity where there is no catalogue. */
export function messageTranslatorFor(locale: string): MessageTranslator {
  const matcher = matcherFor(locale, "messages");
  return matcher ? (text) => translate(text, matcher) : (text) => text;
}

const ENTITIES: Record<string, string> = {
  "&amp;": "&",
  "&#39;": "'",
  "&#039;": "'",
  "&quot;": '"',
  "&nbsp;": " ",
  "&mdash;": "—",
  "&ndash;": "–",
  "&middot;": "·",
  "&copy;": "©",
  "&hellip;": "…",
};
const decode = (text: string) =>
  text.replace(/&(?:#0?39|amp|quot|nbsp|mdash|ndash|middot|copy|hellip);/g, (e) => ENTITIES[e]);
// `<` and `>` stay as the entities they were (decode leaves them alone), so
// only what decode undid is escaped again.
const encode = (text: string) =>
  text
    .replace(/&(?!lt;|gt;|#\d+;|#x[\da-f]+;)/gi, "&amp;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");

/**
 * An email's own wording in `locale`: the text between its tags, piece by
 * piece. Markup, links and whatever a person typed stay exactly as they were.
 */
export function localizeEmailHtml(html: string, locale: string): string {
  const matcher = matcherFor(locale, "email");
  if (!matcher) return html;
  return html
    .split(/(<style[\s\S]*?<\/style>|<!--[\s\S]*?-->|<[^>]+>)/i)
    .map((part) => {
      if (!part.trim() || part.startsWith("<")) return part;
      const source = decode(part).replace(/\s+/g, " ").trim();
      const translated = translate(source, matcher);
      if (translated === source) return part;
      const lead = /^\s*/.exec(part)![0];
      const tail = /\s*$/.exec(part)![0];
      return `${lead}${encode(translated)}${tail}`;
    })
    .join("");
}

export function localizeEmailText(text: string, locale: string): string {
  const matcher = matcherFor(locale, "email");
  if (!matcher) return text;
  return text
    .split("\n")
    .map((line) => translate(line, matcher))
    .join("\n");
}
