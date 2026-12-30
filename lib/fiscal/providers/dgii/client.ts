import "server-only";
import { assertRfceIdentifier, parseRfceConsult, rfceConsultUrl } from "./rfce-consult";
import {
  dgiiDirectNetworkEnabled, dgiiTestecfAuthEndpoints, DgiiTransportError,
} from "./config";

/** Signer must supply real DGII-compatible XMLDSig with an authorized certificate. */
export type DgiiXmlSigner = (xml: string) => Promise<string>;

export type DgiiPilotOptions = {
  environment: "testecf";
  issuerTaxId: string;
  signer: DgiiXmlSigner;
  timeoutMs?: number;
  http?: typeof fetch;
};

const MAX_SEED_BYTES = 64 * 1024;
const MAX_RESPONSE_BYTES = 64 * 1024;
const MAX_TOKEN_LENGTH = 8192;
const TOKEN_CACHE_MS = 45 * 60 * 1000;
const TOKEN_MARGIN_MS = 60 * 1000;

function isSeedXml(xml: string) {
  return /^\s*(?:<\?xml[^>]*\?>\s*)?<SemillaModel(?:\s|>)/.test(xml);
}

function assertSignedSeed(xml: string) {
  if (typeof xml !== "string" || !isSeedXml(xml) ||
      !/<(?:[a-zA-Z_][\w.-]*:)?Signature(?:\s|>)/.test(xml) ||
      Buffer.byteLength(xml, "utf8") > MAX_RESPONSE_BYTES) {
    throw new DgiiTransportError("INVALID_SIGNED_XML");
  }
}

async function readLimited(response: Response, limit: number) {
  const reader = response.body?.getReader();
  if (!reader) throw new DgiiTransportError("BAD_DGII_RESPONSE");
  let total = 0;
  let decoded = "";
  const decoder = new TextDecoder("utf-8", { fatal: true });
  try {
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      total += value.byteLength;
      if (total > limit) {
        await reader.cancel();
        throw new DgiiTransportError("BAD_DGII_RESPONSE");
      }
      decoded += decoder.decode(value, { stream: true });
    }
  } finally { reader.releaseLock(); }
  return decoded + decoder.decode();
}

function parseObject(text: string) {
  let result: unknown;
  try { result = JSON.parse(text); }
  catch { throw new DgiiTransportError("BAD_DGII_RESPONSE"); }
  if (!result || typeof result !== "object" || Array.isArray(result)) {
    throw new DgiiTransportError("BAD_DGII_RESPONSE");
  }
  return result as Record<string, unknown>;
}

/** TesteCF authentication and GET-only RFCE lookup. No receipt or issuance capability. */
export class DgiiPilotClient {
  private readonly http: typeof fetch;
  private readonly timeoutMs: number;
  private token?: string;
  private tokenExpiresAt = 0;

  constructor(private readonly options: DgiiPilotOptions) {
    if (options.environment !== "testecf" ||
        !/^\d{9}$/.test(options.issuerTaxId) || typeof options.signer !== "function") {
      throw new DgiiTransportError("INVALID_CONFIGURATION");
    }
    this.timeoutMs = options.timeoutMs ?? 10_000;
    if (!Number.isInteger(this.timeoutMs) || this.timeoutMs < 100 || this.timeoutMs > 30_000) {
      throw new DgiiTransportError("INVALID_CONFIGURATION");
    }
    this.http = options.http ?? fetch;
  }

  private assertNetwork() {
    if (!dgiiDirectNetworkEnabled()) throw new DgiiTransportError("NETWORK_DISABLED");
  }

  /** Keep timeout alive through body streaming, not merely through fetch headers. */
  async #request(url: string, init: RequestInit, maxBytes = MAX_RESPONSE_BYTES) {
    this.assertNetwork();
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), this.timeoutMs);
    try {
      const response = await this.http(url, {
        ...init, signal: controller.signal, redirect: "error", cache: "no-store",
      });
      return { status: response.status, ok: response.ok, body: await readLimited(response, maxBytes) };
    } finally { clearTimeout(timer); }
  }

  private async authenticateFresh() {
    let seed: string;
    try {
      const result = await this.#request(dgiiTestecfAuthEndpoints.seed, { method: "GET" }, MAX_SEED_BYTES);
      if (!result.ok) throw new DgiiTransportError("AUTHENTICATION_FAILED", result.status);
      seed = result.body;
    } catch (error) {
      if (error instanceof DgiiTransportError) throw error;
      throw new DgiiTransportError("AUTHENTICATION_FAILED");
    }
    if (!isSeedXml(seed)) throw new DgiiTransportError("BAD_DGII_RESPONSE");

    let signed: string;
    try {
      signed = await this.options.signer(seed);
      assertSignedSeed(signed);
    } catch { throw new DgiiTransportError("INVALID_SIGNED_XML"); }

    const form = new FormData();
    form.set("xml", new Blob([signed], { type: "text/xml" }), "semilla_firmada.xml");
    let payload: Record<string, unknown>;
    try {
      const result = await this.#request(dgiiTestecfAuthEndpoints.validateSeed, { method: "POST", body: form });
      if (!result.ok) throw new DgiiTransportError("AUTHENTICATION_FAILED", result.status);
      payload = parseObject(result.body);
    } catch (error) {
      if (error instanceof DgiiTransportError && error.code === "NETWORK_DISABLED") throw error;
      throw new DgiiTransportError("AUTHENTICATION_FAILED");
    }
    if (typeof payload.token !== "string" || payload.token.length < 10 ||
        payload.token.length > MAX_TOKEN_LENGTH || !/^[A-Za-z0-9._~+\/-]+=*$/.test(payload.token)) {
      throw new DgiiTransportError("AUTHENTICATION_FAILED");
    }
    const parsedExpiry = typeof payload.expira === "string" ? Date.parse(payload.expira) : NaN;
    const now = Date.now();
    this.token = payload.token;
    this.tokenExpiresAt = Number.isFinite(parsedExpiry) && parsedExpiry > now
      ? Math.min(parsedExpiry, now + TOKEN_CACHE_MS) : now + TOKEN_CACHE_MS;
  }

  private async bearer(): Promise<Record<string, string>> {
    this.assertNetwork();
    if (!this.token || this.tokenExpiresAt - Date.now() < TOKEN_MARGIN_MS) {
      await this.authenticateFresh();
    }
    return { Authorization: `Bearer ${this.token!}` };
  }

  /** Proves only token acquisition, not certification or emission rights. */
  async verifyAuthentication() {
    await this.bearer();
    return { environment: this.options.environment, issuerTaxId: this.options.issuerTaxId };
  }

  /** Consulta real RFCE: GET, no hace POST ni consume otro e-NCF. */
  async consultRfce(encf: string, securityCode: string) {
    if (this.options.environment !== "testecf") throw new DgiiTransportError("INVALID_CONFIGURATION");
    try { assertRfceIdentifier(this.options.issuerTaxId, encf, securityCode); }
    catch { throw new DgiiTransportError("INVALID_CONFIGURATION"); }
    const headers = await this.bearer();
    let body: string;
    try {
      const result = await this.#request(rfceConsultUrl(this.options.issuerTaxId, encf, securityCode),
        { method: "GET", headers });
      if (!result.ok) throw new DgiiTransportError("RESULT_UNAVAILABLE", result.status);
      body = result.body;
    } catch (error) {
      if (error instanceof DgiiTransportError) throw error;
      throw new DgiiTransportError("RESULT_UNAVAILABLE");
    }
    try { return parseRfceConsult(body, this.options.issuerTaxId, encf); }
    catch { throw new DgiiTransportError("BAD_DGII_RESPONSE"); }
  }

}
