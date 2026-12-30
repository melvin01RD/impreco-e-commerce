import { createHash, X509Certificate } from "node:crypto";
import { DOMParser } from "@xmldom/xmldom";

type XmlElement = NonNullable<ReturnType<DOMParser["parseFromString"]>["documentElement"]>;
import { SignedXml } from "xml-crypto";
import type { FiscalSnapshot } from "../../core/snapshot";

const XMLDSIG = "http://www.w3.org/2000/09/xmldsig#";
const RSA_SHA256 = "http://www.w3.org/2001/04/xmldsig-more#rsa-sha256";
const SHA256 = "http://www.w3.org/2001/04/xmlenc#sha256";
const ENVELOPED = "http://www.w3.org/2000/09/xmldsig#enveloped-signature";

function refuse(code: string): never { throw new Error(code); }

/** Acepta exclusivamente E32 firmado con el mismo certificado configurado para este piloto. */
export function verifyCaseE32(xml: string, snapshot: FiscalSnapshot, signerFingerprint: string) {
  if (!xml || Buffer.byteLength(xml, "utf8") > 256 * 1024 || /<!\s*(?:DOCTYPE|ENTITY)/i.test(xml)) {
    refuse("XML_E32_TAMANO_O_CONTENIDO_INVALIDO");
  }
  let invalid = false;
  const doc = new DOMParser({ onError: () => { invalid = true; } }).parseFromString(xml, "application/xml");
  const root = doc?.documentElement;
  if (invalid || !root || root.tagName !== "ECF" || root.namespaceURI || doc.getElementsByTagName("parsererror").length) {
    refuse("XML_E32_ESTRUCTURA_INVALIDA");
  }
  const signatures = doc.getElementsByTagNameNS(XMLDSIG, "Signature");
  if (signatures.length !== 1 || signatures.item(0)?.parentNode !== root) refuse("XML_E32_FIRMA_NO_UNICA");
  const sig = signatures.item(0)!;
  const children = (element: XmlElement, name: string): XmlElement[] => Array.from(element.childNodes)
    .filter(node => node.nodeType === 1 && (node as XmlElement).tagName === name) as XmlElement[];
  const single = (element: XmlElement, name: string) => {
    const items = children(element, name);
    if (items.length !== 1) return refuse(`XML_E32_CAMPO_${name}_INVALIDO`);
    return items[0];
  };
  const value = (element: XmlElement, name: string) => (single(element, name).textContent ?? "").trim();
  const signedInfo = sig.getElementsByTagNameNS(XMLDSIG, "SignedInfo").item(0);
  const references = sig.getElementsByTagNameNS(XMLDSIG, "Reference");
  if (!signedInfo || references.length !== 1 || references.item(0)?.getAttribute("URI") !== "") {
    refuse("XML_E32_REFERENCIA_FIRMA_NO_PERMITIDA");
  }
  if (sig.getElementsByTagNameNS(XMLDSIG, "SignatureMethod").item(0)?.getAttribute("Algorithm") !== RSA_SHA256 ||
      sig.getElementsByTagNameNS(XMLDSIG, "DigestMethod").item(0)?.getAttribute("Algorithm") !== SHA256) {
    refuse("XML_E32_ALGORITMO_FIRMA_NO_PERMITIDO");
  }
  const transformElements = Array.from(sig.getElementsByTagNameNS(XMLDSIG, "Transform"));
  if (transformElements.length !== 1 || transformElements[0].getAttribute("Algorithm") !== ENVELOPED) {
    refuse("XML_E32_TRANSFORMACION_FIRMA_NO_PERMITIDA");
  }
  const encodedCert = (sig.getElementsByTagNameNS(XMLDSIG, "X509Certificate").item(0)?.textContent ?? "").replace(/\s/g, "");
  if (!/^[A-Za-z0-9+/=]{100,20000}$/.test(encodedCert)) refuse("XML_E32_CERTIFICADO_INVALIDO");
  let cert: X509Certificate;
  try { cert = new X509Certificate(Buffer.from(encodedCert, "base64")); }
  catch { return refuse("XML_E32_CERTIFICADO_INVALIDO"); }
  if (cert.fingerprint256.replace(/:/g, "").toUpperCase() !== signerFingerprint.toUpperCase()) {
    refuse("XML_E32_CERTIFICADO_DISTINTO_DEL_EMISOR_CONFIGURADO");
  }
  try {
    const verifier = new SignedXml({ publicCert: cert.toString() });
    // xml-crypto usa Node del DOM web en sus tipos; @xmldom aporta el nodo equivalente en runtime.
    verifier.loadSignature(sig as unknown as Parameters<SignedXml["loadSignature"]>[0]);
    if (!verifier.checkSignature(xml)) refuse("XML_E32_FIRMA_CRIPTOGRAFICA_INVALIDA");
  } catch { refuse("XML_E32_FIRMA_CRIPTOGRAFICA_INVALIDA"); }

  const head = single(root, "Encabezado");
  const id = single(head, "IdDoc");
  const issuer = single(head, "Emisor");
  const totals = single(head, "Totales");
  const buyer = single(head, "Comprador");
  const encf = value(id, "eNCF");
  const rnc = value(issuer, "RNCEmisor");
  if (snapshot.type !== "E32" || value(id, "TipoeCF") !== "32" || !/^E32\d{10}$/.test(encf) ||
      rnc !== snapshot.issuer.taxId || value(issuer, "RazonSocialEmisor") !== snapshot.issuer.legalName) {
    refuse("XML_E32_EMISOR_O_TIPO_NO_COINCIDE");
  }
  if (value(totals, "MontoGravadoTotal") !== snapshot.totals.base ||
      value(totals, "TotalITBIS") !== snapshot.totals.tax ||
      value(totals, "MontoTotal") !== snapshot.totals.total) {
    refuse("XML_E32_IMPORTES_NO_COINCIDEN_CON_PEDIDO");
  }
  const optional = (element: XmlElement, name: string) => {
    const nodes = children(element, name);
    if (nodes.length > 1) refuse(`XML_E32_CAMPO_${name}_DUPLICADO`);
    return nodes.length ? (nodes[0].textContent ?? "").trim() : "";
  };
  if (optional(buyer, "RNCComprador") !== (snapshot.buyer.taxId ?? "") ||
      optional(buyer, "IdentificadorExtranjero") !== (snapshot.buyer.foreignId ?? "") ||
      optional(buyer, "RazonSocialComprador") !== (snapshot.buyer.legalName ?? "")) {
    refuse("XML_E32_COMPRADOR_NO_COINCIDE_CON_PEDIDO");
  }
  const details = single(root, "DetallesItems");
  const items = children(details, "Item");
  if (items.length !== snapshot.lines.length) refuse("XML_E32_CANTIDAD_LINEAS_NO_COINCIDE");
  for (let index = 0; index < items.length; index++) {
    const line = snapshot.lines[index];
    const item = items[index];
    if (value(item, "NumeroLinea") !== String(index + 1) ||
        value(item, "NombreItem") !== line.description ||
        value(item, "CantidadItem") !== line.quantity ||
        value(item, "PrecioUnitarioItem") !== line.unitPrice ||
        value(item, "MontoItem") !== line.base) {
      refuse("XML_E32_DETALLE_NO_COINCIDE_CON_PEDIDO");
    }
  }
  const securityCode = (sig.getElementsByTagNameNS(XMLDSIG, "SignatureValue").item(0)?.textContent ?? "").replace(/\s/g, "").slice(0, 6);
  if (!/^[A-Za-z0-9+/]{6}$/.test(securityCode)) refuse("XML_E32_CODIGO_SEGURIDAD_INVALIDO");
  return { encf, issuerTaxId: rnc, securityCode,
    xmlSha256: createHash("sha256").update(xml, "utf8").digest("hex"),
    total: snapshot.totals.total,
  };
}
