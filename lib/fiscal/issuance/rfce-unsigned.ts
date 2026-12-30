import { X509Certificate } from "node:crypto";
import { DOMParser } from "@xmldom/xmldom";
import { SignedXml } from "xml-crypto";

const DS = "http://www.w3.org/2000/09/xmldsig#";
type XmlElement = ReturnType<DOMParser["parseFromString"]>["documentElement"];
const NO_DTD = /<!\s*(?:DOCTYPE|ENTITY)/i;
function fail(code: string): never { throw new Error(code); }
function xml(value: string): string {
  return value.replace(/[&<>"']/g, char => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&apos;" }[char]!));
}
function element(name: string, text: string) { return `<${name}>${xml(text)}</${name}>`; }
function descendant(root: XmlElement, path: string): string {
  let current: XmlElement | null = root;
  for (const part of path.split("/")) {
    if (!current) return fail(`RFCE_FALTA_${part}`);
    const parent: XmlElement = current;
    current = (Array.from(parent.childNodes).find(node => node != null && node.nodeType === 1 &&
      (node as NonNullable<XmlElement>).tagName === part) as NonNullable<XmlElement> | undefined) ?? null;
  }
  if (!current || !current.textContent?.trim()) return fail(`RFCE_FALTA_${path}`);
  return current.textContent.trim();
}
function optional(root: XmlElement, path: string): string {
  try { return descendant(root, path); } catch { return ""; }
}

/**
 * Confecciona resumen RFCE siguiendo la misma estructura que la prueba DGII aceptada.
 * Requiere firma E32 RSA-SHA256 verificable; NO significa autorización del emisor.
 */
export function buildUnsignedRfceFromSignedE32(signedEcf: string) {
  if (typeof signedEcf !== "string" || Buffer.byteLength(signedEcf, "utf8") > 4 * 1024 * 1024 || NO_DTD.test(signedEcf)) {
    return fail("ECF_NO_PERMITIDO");
  }
  const doc = new DOMParser().parseFromString(signedEcf, "application/xml");
  const root = doc.documentElement;
  if (!root || root.tagName !== "ECF" || root.namespaceURI) return fail("ECF_RAIZ_INVALIDA");
  const signatures = doc.getElementsByTagNameNS(DS, "Signature");
  const certificateNodes = doc.getElementsByTagNameNS(DS, "X509Certificate");
  if (signatures.length !== 1 || certificateNodes.length !== 1) return fail("ECF_FIRMA_AMBIGUA");
  const certBase64 = certificateNodes.item(0)?.textContent?.replace(/\s/g, "") ?? "";
  if (!/^[A-Za-z0-9+/=]+$/.test(certBase64) || certBase64.length < 500) return fail("ECF_CERTIFICADO_INVALIDO");
  let cert: X509Certificate;
  try { cert = new X509Certificate(Buffer.from(certBase64, "base64")); }
  catch { return fail("ECF_CERTIFICADO_INVALIDO"); }
  try {
    const verifier = new SignedXml({ publicCert: cert.toString() });
    // xml-crypto usa Node del DOM web en sus tipos; @xmldom aporta el nodo equivalente en runtime.
    verifier.loadSignature(signatures.item(0)! as unknown as Parameters<SignedXml["loadSignature"]>[0]);
    if (!verifier.checkSignature(signedEcf)) return fail("ECF_FIRMA_INVALIDA");
  } catch { return fail("ECF_FIRMA_INVALIDA"); }
  const encf = descendant(root, "Encabezado/IdDoc/eNCF");
  const issuerTaxId = descendant(root, "Encabezado/Emisor/RNCEmisor");
  const total = descendant(root, "Encabezado/Totales/MontoTotal");
  const sigValue = signatures.item(0)!.getElementsByTagNameNS(DS, "SignatureValue").item(0)?.textContent?.trim() ?? "";
  if (!/^E32\d{10}$/.test(encf) || !/^\d{9}$/.test(issuerTaxId) ||
      !/^(0|[1-9]\d*)\.\d{2}$/.test(total) || Number(total) <= 0 || Number(total) >= 250000 ||
      sigValue.length < 6) return fail("ECF_DATOS_RFCE_INVALIDOS");
  const securityCode = sigValue.slice(0, 6);
  const head = [
    element("Version", descendant(root, "Encabezado/Version")),
    `<IdDoc>${["TipoeCF", "eNCF", "TipoIngresos", "TipoPago"].map(name => element(name, descendant(root, `Encabezado/IdDoc/${name}`))).join("")}</IdDoc>`,
    `<Emisor>${["RNCEmisor", "RazonSocialEmisor", "FechaEmision"].map(name => element(name, descendant(root, `Encabezado/Emisor/${name}`))).join("")}</Emisor>`,
    `<Comprador>${["RNCComprador", "IdentificadorExtranjero", "RazonSocialComprador"].map(name => {
      const value = optional(root, `Encabezado/Comprador/${name}`);
      return value ? element(name, value) : "";
    }).join("")}</Comprador>`,
    `<Totales>${["MontoGravadoTotal", "MontoGravadoI1", "TotalITBIS", "TotalITBIS1", "MontoTotal"].map(name => element(name, descendant(root, `Encabezado/Totales/${name}`))).join("")}</Totales>`,
    element("CodigoSeguridadeCF", securityCode),
  ];
  return { unsignedXml: `<?xml version="1.0" encoding="utf-8"?><RFCE><Encabezado>${head.join("")}</Encabezado></RFCE>`,
    encf, issuerTaxId, total, securityCode };
}
