import type { FiscalSnapshot } from "../core/snapshot";

/**
 * An UNSIGNED, INCOMPLETE E32 visual draft, generated from the immutable snapshot.
 * It is intentionally not a valid DGII e-CF: it has no authorized e-NCF,
 * issuance date, XSD validation, XMLDSig signature, or linked RFCE.
 * Keep this entirely separate from certified e-CF issuance.
 */
function escapeXml(value: string | number): string {
  return String(value).replace(/[&<>"']/g, char => ({
    "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&apos;",
  }[char] as string));
}

function element(tag: string, value: string | number, indent = ""): string {
  return `${indent}<${tag}>${escapeXml(value)}</${tag}>`;
}

export function buildE32DraftXml(snapshot: FiscalSnapshot): string {
  if (snapshot.type !== "E32") throw new Error("SOLO_E32_ADMITIDO_EN_BORRADOR");
  if (snapshot.currency !== "DOP" || snapshot.lines.length === 0) throw new Error("DATOS_FISCALES_INVALIDOS");
  const taxable = snapshot.lines.some(line => line.treatment === "taxable" && Number(line.rate) > 0);
  const exempt = snapshot.lines.some(line => line.treatment === "exempt");
  const amountOf = (treatment: "taxable" | "exempt") => (snapshot.lines.filter(l => l.treatment === treatment).reduce((sum, l) => sum + Math.round(Number(l.base) * 100), 0) / 100).toFixed(2);
  const details = snapshot.lines.map((line, i) => [
    "    <Item>",
    element("NumeroLinea", i + 1, "      "),
    element("IndicadorFacturacion", line.treatment === "taxable" ? "1" : "2", "      "),
    element("NombreItem", line.description, "      "),
    element("CantidadItem", line.quantity, "      "),
    element("PrecioUnitarioItem", line.unitPrice, "      "),
    element("MontoItem", line.base, "      "),
    "    </Item>",
  ].join("\n")).join("\n");
  return [
    '<?xml version="1.0" encoding="UTF-8"?>',
    '<!-- BORRADOR IMPRECO DEV: NO VALIDO PARA DGII. SIN e-NCF, SIN FIRMA, SIN VALIDACION XSD Y SIN ENVIO. -->',
    '<ECF>',
    '  <Encabezado>',
    element("Version", "1.0", "    "),
    '    <IdDoc>',
    element("TipoeCF", "32", "      "),
    element("IndicadorMontoGravado", taxable ? "1" : "0", "      "),
    '    </IdDoc>',
    '    <Emisor>',
    element("RNCEmisor", snapshot.issuer.taxId, "      "),
    element("RazonSocialEmisor", snapshot.issuer.legalName, "      "),
    '    </Emisor>',
    '    <Totales>',
    ...(taxable ? [element("MontoGravadoTotal", amountOf("taxable"), "      ")] : []),
    ...(exempt ? [element("MontoExento", amountOf("exempt"), "      ")] : []),
    element("TotalITBIS", snapshot.totals.tax, "      "),
    element("MontoTotal", snapshot.totals.total, "      "),
    '    </Totales>',
    '  </Encabezado>',
    '  <DetallesItems>',
    details,
    '  </DetallesItems>',
    '</ECF>',
    '',
  ].join("\n");
}
