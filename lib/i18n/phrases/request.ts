import mongoose from "mongoose";
import { NextResponse } from "next/server";
import { getSettingsLean } from "@/models/settings.model";
import { defaultLocale, isValidLocale, type Locale } from "@/config/i18n.config";
import { LOCALE_COOKIE_NAME, resolveLocaleRouting } from "@/lib/i18n/locale-prefix";
import { messageTranslatorFor, type MessageTranslator } from "./messages";

let lastDefault: Locale = defaultLocale;

/**
 * The languages the store serves. With no database at hand it answers with the
 * last default it read: an error page must not wait for a connection that is
 * exactly what failed.
 */
async function readRouting() {
  if (mongoose.connection.readyState !== mongoose.ConnectionStates.connected) {
    return { storeDefault: lastDefault, enabled: [lastDefault] };
  }
  try {
    const routing = resolveLocaleRouting((await getSettingsLean())?.general);
    lastDefault = routing.storeDefault;
    return routing;
  } catch {
    return { storeDefault: lastDefault, enabled: [lastDefault] };
  }
}

/** The store's own language: what emails and notifications are written in. */
export async function getStoreLocale(): Promise<Locale> {
  return (await readRouting()).storeDefault;
}

export async function getStoreMessageTranslator(): Promise<MessageTranslator> {
  return messageTranslatorFor(await getStoreLocale());
}

function cookieLocale(request: Request | undefined) {
  const header = request?.headers?.get("cookie") ?? "";
  for (const pair of header.split(";")) {
    const [name, value] = pair.trim().split("=");
    if (name === LOCALE_COOKIE_NAME && isValidLocale(value)) return value;
  }
  return undefined;
}

/** The language an API caller is reading: the one they browse in, or the store's. */
export async function getApiLocale(request?: Request): Promise<Locale> {
  const { enabled, storeDefault } = await readRouting();
  const chosen = cookieLocale(request);
  return chosen && enabled.includes(chosen) ? chosen : storeDefault;
}

/**
 * `response` with the sentence it tells the caller in their language. Only the
 * envelope's own words — `message`, `error`, per-field `errors` — are touched:
 * `data` is the store's content, and `code` is what clients branch on.
 */
export async function localizeApiResponse<T extends Response>(
  response: T,
  request?: Request,
): Promise<T> {
  const speaks =
    response instanceof Response &&
    (response.status >= 400 || (request?.method ?? "GET") !== "GET") &&
    response.status !== 204 &&
    response.status !== 304 &&
    (response.headers.get("content-type") ?? "").includes("application/json");
  if (!speaks) return response;

  try {
    const translate = messageTranslatorFor(await getApiLocale(request));
    const body: unknown = await response.clone().json();
    if (!body || typeof body !== "object" || Array.isArray(body)) return response;

    const before = body as Record<string, unknown>;
    const after = { ...before };
    let changed = false;
    for (const key of ["message", "error"]) {
      const text = before[key];
      if (typeof text !== "string") continue;
      after[key] = translate(text);
      changed ||= after[key] !== text;
    }
    if (before.errors && typeof before.errors === "object") {
      const each = (value: unknown): unknown => {
        if (typeof value === "string") {
          const translated = translate(value);
          changed ||= translated !== value;
          return translated;
        }
        return Array.isArray(value) ? value.map(each) : value;
      };
      after.errors = Array.isArray(before.errors)
        ? before.errors.map(each)
        : Object.fromEntries(
            Object.entries(before.errors).map(([field, value]) => [field, each(value)]),
          );
    }
    if (!changed) return response;

    const headers = new Headers(response.headers);
    headers.delete("content-length");
    return new NextResponse(JSON.stringify(after), {
      status: response.status,
      statusText: response.statusText,
      headers,
    }) as unknown as T;
  } catch {
    // The untranslated answer beats none.
    return response;
  }
}

/** `localizeApiResponse` for a route handler that does not go through `withApi`. */
export function withLocalizedMessages<TArgs extends [Request, ...unknown[]]>(
  handler: (...args: TArgs) => Promise<Response>,
): (...args: TArgs) => Promise<Response> {
  return async (...args) => localizeApiResponse(await handler(...args), args[0]);
}
