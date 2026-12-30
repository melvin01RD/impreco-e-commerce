import assert from "node:assert/strict";
import { test } from "node:test";
import { buildE32DraftXml } from "../../lib/fiscal/manual/ecf32-draft";
import type { FiscalSnapshot } from "../../lib/fiscal/core/snapshot";

const fixture: FiscalSnapshot = {
  version: 1, type: "E32", source: { kind: "order", id: "feedface00000000000000a2", reference: "QA-SYNTH-XML-B" },
  issuer: { taxId: "000000000", legalName: "EMISOR SINTETICO" }, buyer: {}, currency: "DOP",
  lines: [{ id: "1", description: "Artículo <sintético> & QA", quantity: "1", unitPrice: "123.00", treatment: "taxable", rate: "18", priceIncludesTax: false, discount: "0.00", base: "123.00", tax: "22.14", total: "145.14", classificationReference: "Test" }],
  totals: { base: "123.00", tax: "22.14", total: "145.14", nonBillable: "0.00" }, ruleVersion: "test",
};

test("generates readable E32 XML draft from snapshot with escaped descriptions", () => {
  const xml = buildE32DraftXml(fixture);
  assert.match(xml, /<TipoeCF>32<\/TipoeCF>/);
  assert.match(xml, /<RNCEmisor>000000000<\/RNCEmisor>/);
  assert.match(xml, /<MontoTotal>145\.14<\/MontoTotal>/);
  assert.match(xml, /Artículo &lt;sintético&gt; &amp; QA/);
  assert.match(xml, /NO VALIDO PARA DGII/);
  assert.doesNotMatch(xml, /<eNCF>|<Signature>|<FechaEmision>/);
});

test("blocks non-E32 documents", () => {
  assert.throws(() => buildE32DraftXml({ ...fixture, type: "E31" }), /SOLO_E32/);
});
