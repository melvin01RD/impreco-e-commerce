import { afterEach, test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { NextRequest } from "next/server";
import { readManualBody, readManualJson } from "../../lib/fiscal/manual/http";
import { DgiiPilotClient } from "../../lib/fiscal/providers/dgii/client";
import { DgiiTransportError, dgiiTestecfAuthEndpoints } from "../../lib/fiscal/providers/dgii/config";

const envKeys = ["NODE_ENV", "FISCAL_PROVIDER_MODE", "FISCAL_DGII_PILOT",
  "FISCAL_DGII_NETWORK", "FISCAL_DGII_TRANSMIT"] as const;
const env = process.env as Record<string, string | undefined>;
const before = new Map(envKeys.map(key => [key, env[key]]));
afterEach(() => {
  for (const [key, value] of before) {
    if (value === undefined) delete env[key];
    else env[key] = value;
  }
});
function enableFlags() {
  Object.assign(env, { NODE_ENV: "test", FISCAL_PROVIDER_MODE: "dgii-free",
    FISCAL_DGII_PILOT: "true", FISCAL_DGII_NETWORK: "true", FISCAL_DGII_TRANSMIT: "true" });
}

const seed = "<SemillaModel><valor>synthetic</valor></SemillaModel>";
const signer = async (xml: string) => xml.replace("</SemillaModel>", "<Signature>synthetic</Signature></SemillaModel>");
const issuerTaxId = "000000000";
const encf = "E320000543210";
const securityCode = "ABC+12";
const options = { environment: "testecf", issuerTaxId, signer } as const;
const hasCode = (code: string) => (error: unknown) =>
  error instanceof DgiiTransportError && error.code === code;

test("TesteCF only, with explicit opt-in and no network in production", async () => {
  enableFlags();
  let requests = 0;
  const http: typeof fetch = async () => { requests++; throw new Error("Unexpected request"); };
  const client = new DgiiPilotClient({ ...options, http });
  assert.throws(() => new DgiiPilotClient({ ...options, environment: "ecf" as "testecf", http }), hasCode("INVALID_CONFIGURATION"));
  env.NODE_ENV = "production";
  await assert.rejects(client.verifyAuthentication(), hasCode("NETWORK_DISABLED"));
  env.NODE_ENV = "test";
  for (const key of ["FISCAL_PROVIDER_MODE", "FISCAL_DGII_PILOT", "FISCAL_DGII_NETWORK"] as const) {
    const value = env[key];
    delete env[key];
    await assert.rejects(client.verifyAuthentication(), hasCode("NETWORK_DISABLED"));
    env[key] = value;
  }
  assert.equal(requests, 0);
});

test("even all flags allow only seed authentication and RFCE GET; no receipt transport", async () => {
  enableFlags();
  const calls: { url: URL; init?: RequestInit }[] = [];
  const http: typeof fetch = async (url, init) => {
    const address = new URL(String(url));
    calls.push({ url: address, init });
    if (address.href === dgiiTestecfAuthEndpoints.seed) return new Response(seed);
    if (address.href === dgiiTestecfAuthEndpoints.validateSeed) {
      return Response.json({ token: "synthetic-token-123", expira: "2099-01-01T00:00:00Z" });
    }
    if (address.origin === "https://fc.dgii.gov.do" && address.pathname.startsWith("/testecf/consultarfce/")) {
      return Response.json({ encf, estado: "Aceptado", codigo: "1", secuenciaUtilizada: true });
    }
    throw new Error("Unexpected destination");
  };
  const client = new DgiiPilotClient({ ...options, http });
  assert.equal("submitSignedDocument" in client, false);
  assert.equal("request" in client, false);
  await assert.rejects(client.consultRfce(encf, "invalid"), hasCode("INVALID_CONFIGURATION"));
  assert.deepEqual([...calls], []);
  assert.deepEqual(await client.verifyAuthentication(), { environment: "testecf", issuerTaxId });
  assert.equal((await client.consultRfce(encf, securityCode)).status, "Aceptado");
  assert.deepEqual(calls.map(call => call.init?.method), ["GET", "POST", "GET"]);
  assert.ok(calls.every(call => call.init?.redirect === "error" && call.init.cache === "no-store"));
  assert.equal(calls[0].url.href, "https://ecf.dgii.gov.do/testecf/autenticacion/api/autenticacion/semilla");
  assert.equal(calls[1].url.href, "https://ecf.dgii.gov.do/testecf/autenticacion/api/autenticacion/validarsemilla");
  const file = (calls[1].init!.body as FormData).get("xml") as File;
  assert.equal(await file.text(), await signer(seed));
  assert.equal(calls[2].url.searchParams.get("Cod_Seguridad_eCF"), securityCode);
  assert.match(calls[2].url.search, /ABC%2B12/);
  assert.equal(new Headers(calls[2].init!.headers).get("authorization"), "Bearer synthetic-token-123");
});

test("invalid signed seed or malformed token fails closed", async () => {
  enableFlags();
  let requests = 0;
  const http: typeof fetch = async (_url, init) => {
    requests++;
    return init?.method === "GET" ? new Response(seed)
      : Response.json({ token: 123, privateField: "sensitive" });
  };
  await assert.rejects(new DgiiPilotClient({ ...options, signer: async xml => xml, http }).verifyAuthentication(),
    hasCode("INVALID_SIGNED_XML"));
  assert.equal(requests, 1);
  await assert.rejects(new DgiiPilotClient({ ...options, http }).verifyAuthentication(),
    (error: unknown) => hasCode("AUTHENTICATION_FAILED")(error) && !(error as Error).message.includes("sensitive"));
  assert.equal(requests, 3);
});

test("application call sites stay admin-only with demo and same-origin guards", () => {
  const source = (path: string) => readFileSync(new URL(path, import.meta.url), "utf8");
  const direct = source("../../app/api/admin/fiscal/dgii-direct/route.ts");
  const link = source("../../app/api/admin/fiscal/cases/[id]/dgii-testecf-link/route.ts");
  for (const route of [direct, link]) {
    assert.match(route, /export const POST = withApi(?:<[^>]+>)?\(\{\s*auth:\s*"admin"/);
    assert.match(route, /demo:\s*"block-mutations"/);
    assert.match(route, /rateLimit:/);
    assert.match(route, /dgiiTestecfConfigured\(\)/);
    assert.doesNotMatch(route, /submitSignedDocument|\/recepcion(?:fc)?\//i);
  }
  assert.match(direct, /readManualJson\(request\)/);
  assert.match(direct, /transmissionEnabled: false/);
  assert.match(link, /assertSameOrigin\(request\)/);
  assert.match(link, /readManualBody\(request,320_000\)/);
  assert.match(link, /FiscalDgiiTestecfLink\.collection\.indexes\(\)/);
  assert.ok(link.indexOf("verifyCaseE32(await file.text()") < link.indexOf("client.consultRfce("));
});

test("body limits work with a missing or understated Content-Length, and JSON rejects foreign origins", async () => {
  for (const size of [undefined, "1"]) {
    const headers = new Headers();
    if (size) headers.set("content-length", size);
    const request = new NextRequest("http://localhost/api/fiscal", {
      method: "POST", body: "12345", headers,
    });
    await assert.rejects(readManualBody(request, 4), { statusCode: 413 });
  }
  const request = new NextRequest("http://localhost/api/fiscal", {
    method: "POST", body: "{}",
    headers: { origin: "https://different.example", "content-type": "application/json" },
  });
  await assert.rejects(readManualJson(request), { statusCode: 403 });
});
