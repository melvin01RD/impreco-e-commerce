/** Contrato de respuesta real observado en TesteCF. No inventar estado por HTTP 200. */
export type RfceConsultResult = {
  environment: "testecf";
  issuerTaxId: string;
  encf: string;
  status: "Aceptado" | "Aceptado Condicional" | "Rechazado" | "En Proceso" | "No encontrado" | "Indeterminado";
  code: string | null;
  sequenceUsed: boolean | null;
  messages: { code: string; value: string }[];
};

export function assertRfceIdentifier(issuerTaxId: string, encf: string, securityCode: string) {
  if (!/^\d{9}$/.test(issuerTaxId) || !/^E32\d{10}$/.test(encf) ||
      !/^[A-Za-z0-9+/]{6}$/.test(securityCode)) throw new Error("PARAMETROS_RFCE_INVALIDOS");
}

export function rfceConsultUrl(issuerTaxId: string, encf: string, securityCode: string) {
  assertRfceIdentifier(issuerTaxId, encf, securityCode);
  const url = new URL("https://fc.dgii.gov.do/testecf/consultarfce/api/Consultas/Consulta");
  url.searchParams.set("RNC_Emisor", issuerTaxId);
  url.searchParams.set("ENCF", encf);
  url.searchParams.set("Cod_Seguridad_eCF", securityCode);
  return url.toString();
}

export function rfceTimbreUrl(issuerTaxId: string, encf: string, total: string, securityCode: string) {
  assertRfceIdentifier(issuerTaxId, encf, securityCode);
  if (!/^(0|[1-9]\d{0,8})\.\d{2}$/.test(total)) throw new Error("MONTO_RFCE_INVALIDO");
  const url = new URL("https://fc.dgii.gov.do/testecf/consultatimbrefc");
  url.searchParams.set("rncemisor", issuerTaxId);
  url.searchParams.set("encf", encf);
  url.searchParams.set("montototal", total);
  url.searchParams.set("codigoseguridad", securityCode);
  return url.toString();
}

export function parseRfceConsult(body: string, issuerTaxId: string, encf: string): RfceConsultResult {
  let value: unknown;
  try { value = JSON.parse(body); }
  catch { throw new Error("CONSULTA_RFCE_RESPUESTA_NO_JSON"); }
  if (!value || Array.isArray(value) || typeof value !== "object") throw new Error("CONSULTA_RFCE_RESPUESTA_INVALIDA");
  const obj = value as Record<string, unknown>;
  // La DGII respondió expresamente ENCF en la consulta real; rechazar respuestas cruzadas.
  const receivedEncf = obj.encf ?? obj.eNCF ?? obj.ENCF;
  if (receivedEncf !== encf) throw new Error("CONSULTA_RFCE_IDENTIDAD_NO_COINCIDE");
  const states = ["Aceptado", "Aceptado Condicional", "Rechazado", "En Proceso", "No encontrado"] as const;
  const raw = String(obj.estado ?? "");
  const status = (states as readonly string[]).includes(raw) ? raw as RfceConsultResult["status"] : "Indeterminado";
  const code = obj.codigo === null || obj.codigo === undefined ? null : String(obj.codigo).slice(0, 20);
  const messages = Array.isArray(obj.mensajes) ? obj.mensajes.slice(0, 15).map(value => {
    const message = value && typeof value === "object" ? value as Record<string, unknown> : {};
    return { code: String(message.codigo ?? "").slice(0, 20), value: String(message.valor ?? "").slice(0, 240) };
  }) : [];
  return {
    environment: "testecf", issuerTaxId, encf, status, code,
    sequenceUsed: typeof obj.secuenciaUtilizada === "boolean" ? obj.secuenciaUtilizada : null,
    messages,
  };
}
