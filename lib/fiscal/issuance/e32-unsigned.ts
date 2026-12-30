import type { FiscalSnapshot } from "../core/snapshot";

/**
 * Pre-firma E32 de alcance deliberadamente acotado: DOP, ITBIS 18%, sin descuentos,
 * recargos, transporte, montos no facturables o impuestos especiales.
 * NO asigna e-NCF, NO afirma autorizaciones, NO firma ni envia nada.
 * Requiere validación del XSD oficial antes y después de firmar.
 */
export type E32SigningData = {
  encf: string;
  issuerAddress: string;
  issuedOn: string; // AAAA-MM-DD, hora civil RD
  paymentType: "1" | "2";
  dueOn?: string; // AAAA-MM-DD, obligatorio para credito
  signedAt: string; // dd-MM-AAAA HH:mm:ss, se actualiza justo antes de la firma
};

const E32 = /^E32\d{10}$/;
const DMY = /^\d{2}-\d{2}-\d{4} \d{2}:\d{2}:\d{2}$/;
function fail(code: string): never { throw new Error(code); }
function xml(value: string | number): string {
  return String(value).replace(/[&<>"']/g, c => ({ "&":"&amp;", "<":"&lt;", ">":"&gt;", '"':"&quot;", "'":"&apos;" }[c]!));
}
function tag(name: string, value: string | number, indent = ""): string { return `${indent}<${name}>${xml(value)}</${name}>`; }
function date(s: string): string {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(s)) return fail("FECHA_INVALIDA");
  const [yy, mm, dd] = s.split("-").map(Number);
  const test = new Date(Date.UTC(yy, mm - 1, dd));
  if (test.getUTCFullYear() !== yy || test.getUTCMonth() !== mm - 1 || test.getUTCDate() !== dd) return fail("FECHA_INVALIDA");
  return `${String(dd).padStart(2,"0")}-${String(mm).padStart(2,"0")}-${yy}`;
}
function cents(text: string): bigint { if (!/^(0|[1-9]\d{0,13})\.\d{2}$/.test(text)) return fail("IMPORTE_INVALIDO"); return BigInt(text.replace(".", "")); }
function round(qty: string, unit: string): bigint {
  if (!/^\d+(?:\.\d{1,4})?$/.test(qty) || !/^\d+(?:\.\d{1,4})?$/.test(unit)) return fail("PRECISION_NO_ADMITIDA");
  const q = BigInt(qty.split(".")[0] + (qty.split(".")[1] ?? "").padEnd(4,"0"));
  const u = BigInt(unit.split(".")[0] + (unit.split(".")[1] ?? "").padEnd(4,"0"));
  return (q * u + BigInt(500000)) / BigInt(1000000);
}
export function buildE32ForSigning(s: FiscalSnapshot, data: E32SigningData): string {
  if (s.type !== "E32" || s.currency !== "DOP" || !s.lines.length || !s.lines.every(l => l.treatment === "taxable" && l.rate === "18" && !l.priceIncludesTax && l.discount === "0.00") || s.totals.nonBillable !== "0.00") return fail("OPERACION_NO_SOPORTADA_EN_PILOTO_E32");
  if (!E32.test(data.encf)) return fail("ENCF_E32_INVALIDO");
  if (!/^\d{9}$/.test(s.issuer.taxId || "") || !s.issuer.legalName || !data.issuerAddress?.trim() || data.issuerAddress.length > 100) return fail("EMISOR_INCOMPLETO");
  if (s.totals.total && cents(s.totals.total) >= BigInt(25_000_000)) return fail("E32_MAYOR_IGUAL_250000_USA_ECF_COMPLETO");
  if (data.paymentType !== "1" && data.paymentType !== "2") return fail("TIPO_PAGO_INVALIDO");
  if (data.paymentType === "2" && (!data.dueOn || data.dueOn < data.issuedOn)) return fail("FECHA_PAGO_REQUERIDA");
  if (!DMY.test(data.signedAt)) return fail("FECHA_HORA_FIRMA_INVALIDA");
  const issued = date(data.issuedOn);
  if (data.paymentType === "2") date(data.dueOn!);
  if (s.lines.length > 1000) return fail("DEMASIADAS_LINEAS");
  const items = s.lines.map((line, index) => {
    if (round(line.quantity, line.unitPrice) !== cents(line.base) || cents(line.tax) !== (cents(line.base) * BigInt(18) + BigInt(50)) / BigInt(100) || cents(line.total) !== cents(line.base) + cents(line.tax)) return fail("DESCUADRE_LINEA_FISCAL");
    return ["    <Item>", tag("NumeroLinea", index + 1, "      "), tag("IndicadorFacturacion", "1", "      "),
      tag("NombreItem", line.description, "      "), tag("CantidadItem", line.quantity, "      "),
      tag("PrecioUnitarioItem", line.unitPrice, "      "), tag("MontoItem", line.base, "      "), "    </Item>"].join("\n");
  }).join("\n");
  const sumBase = s.lines.reduce((v,l)=>v + cents(l.base),BigInt(0));
  const sumTax = s.lines.reduce((v,l)=>v + cents(l.tax),BigInt(0));
  if (cents(s.totals.base) !== sumBase || cents(s.totals.tax) !== sumTax || cents(s.totals.total) !== sumBase + sumTax) return fail("DESCUADRE_TOTAL_FISCAL");
  // El comprador es opcional para E32 <250 mil. El nodo Comprador se conserva,
  // y sus datos solo se incluyen cuando fueron capturados en el expediente.
  const buyer = [
    "    <Comprador>",
    ...(s.buyer.taxId ? [tag("RNCComprador",s.buyer.taxId,"      ")] : []),
    ...(s.buyer.foreignId ? [tag("IdentificadorExtranjero",s.buyer.foreignId,"      ")] : []),
    ...(s.buyer.legalName ? [tag("RazonSocialComprador",s.buyer.legalName,"      ")] : []),
    "    </Comprador>",
  ];
  return [
    '<?xml version="1.0" encoding="UTF-8"?>',
    '<ECF>',
    '  <Encabezado>',
    tag("Version","1.0","    "),
    '    <IdDoc>',tag("TipoeCF","32","      "),tag("eNCF",data.encf,"      "),
    // 0: precio de la linea SIN ITBIS, 1: CON ITBIS.
    tag("IndicadorMontoGravado","0","      "),tag("TipoIngresos","01","      "),tag("TipoPago",data.paymentType,"      "),
    ...(data.paymentType === "2" ? [tag("FechaLimitePago",date(data.dueOn!),"      ")] : []),
    '    </IdDoc>',
    '    <Emisor>', tag("RNCEmisor",s.issuer.taxId!,"      "),tag("RazonSocialEmisor",s.issuer.legalName!,"      "),
    tag("DireccionEmisor",data.issuerAddress.trim(),"      "),tag("FechaEmision",issued,"      "),'    </Emisor>',
    ...buyer,
    '    <Totales>',tag("MontoGravadoTotal",s.totals.base,"      "),tag("MontoGravadoI1",s.totals.base,"      "),
    tag("ITBIS1","18","      "),tag("TotalITBIS",s.totals.tax,"      "),tag("TotalITBIS1",s.totals.tax,"      "),
    tag("MontoTotal",s.totals.total,"      "),'    </Totales>',
    '  </Encabezado>','  <DetallesItems>',items,'  </DetallesItems>',
    tag("FechaHoraFirma",data.signedAt,"  "),
    '</ECF>','',
  ].join("\n");
}
