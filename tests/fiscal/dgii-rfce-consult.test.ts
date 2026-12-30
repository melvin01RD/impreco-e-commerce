import { test } from "node:test";
import assert from "node:assert/strict";
import { assertRfceIdentifier, rfceConsultUrl, rfceTimbreUrl, parseRfceConsult } from "../../lib/fiscal/providers/dgii/rfce-consult";

const RNC = "000000000";
const ENCF = "E320000543210";
const CODE = "ABC+12";
const payload = JSON.stringify({ encf: ENCF, estado: "Aceptado", secuenciaUtilizada: true,
  codigo: "1", mensajes: [{ codigo: "0", valor: "" }] });

test("consulta RFCE reproduce la forma oficial sin permitir hosts arbitrarios", () => {
  const url = new URL(rfceConsultUrl(RNC, ENCF, CODE));
  assert.equal(url.hostname, "fc.dgii.gov.do");
  assert.equal(url.pathname, "/testecf/consultarfce/api/Consultas/Consulta");
  assert.equal(url.searchParams.get("RNC_Emisor"), RNC);
  assert.equal(url.searchParams.get("ENCF"), ENCF);
  assert.equal(url.searchParams.get("Cod_Seguridad_eCF"), CODE);
  assert.throws(() => assertRfceIdentifier(RNC, ENCF, "a&b?12"));
  assert.throws(() => rfceConsultUrl(RNC, "E310000001144", CODE));
});

test("respuesta DGII aceptada tiene identidad, código y secuencia utilizada", () => {
  const result = parseRfceConsult(payload, RNC, ENCF);
  assert.equal(result.status, "Aceptado");
  assert.equal(result.code, "1");
  assert.equal(result.sequenceUsed, true);
  assert.deepEqual(result.messages, [{ code: "0", value: "" }]);
});

test("HTTP 200 no constituye aceptación sin estado e identidad verificados", () => {
  assert.throws(() => parseRfceConsult("<html>OK</html>", RNC, ENCF));
  assert.throws(() => parseRfceConsult(payload, RNC, "E320000543211"));
  assert.equal(parseRfceConsult(JSON.stringify({ encf: ENCF, estado: "Pendiente?" }), RNC, ENCF).status, "Indeterminado");
});

test("URL timbre para E32 solo utiliza el entorno de prueba", () => {
  const url = new URL(rfceTimbreUrl(RNC, ENCF, "118.00", CODE));
  assert.equal(url.hostname, "fc.dgii.gov.do");
  assert.equal(url.pathname, "/testecf/consultatimbrefc");
  assert.equal(url.searchParams.get("montototal"), "118.00");
  assert.throws(() => rfceTimbreUrl(RNC, ENCF, "118.009", CODE));
});
