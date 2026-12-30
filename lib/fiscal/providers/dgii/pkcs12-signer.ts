import "server-only";
import { readFile } from "node:fs/promises";
import { createPrivateKey, createPublicKey, X509Certificate } from "node:crypto";
import forge from "node-forge";
import { DOMParser, XMLSerializer } from "@xmldom/xmldom";
import { SignedXml } from "xml-crypto";

// El servicio DGII validó una semilla firmada con Canonical XML 1.0 inclusivo
// y la transformación enveloped-signature. Ninguna clave privada sale del servidor.
const XMLDSIG = "http://www.w3.org/2000/09/xmldsig#";
const C14N = "http://www.w3.org/TR/2001/REC-xml-c14n-20010315";
const ENV = `${XMLDSIG}enveloped-signature`;
const SHA256 = "http://www.w3.org/2001/04/xmlenc#sha256";
const RSA_SHA256 = "http://www.w3.org/2001/04/xmldsig-more#rsa-sha256";
const MAX_P12_BYTES = 1000 * 1024;
const MAX_XML_BYTES = 4 * 1024 * 1024;

type DocumentRoot = "SemillaModel" | "ECF" | "RFCE";

export class DgiiSignatureError extends Error {
  constructor(public readonly code: string) { super(code); this.name = "DgiiSignatureError"; }
}

function parseSafeXml(raw: string, expectedRoot: DocumentRoot) {
  if (!raw || Buffer.byteLength(raw, "utf8") > MAX_XML_BYTES || /<!\s*(?:DOCTYPE|ENTITY)/i.test(raw)) {
    throw new DgiiSignatureError("XML_ENTRADA_NO_PERMITIDA");
  }
  let invalid = false;
  const doc = new DOMParser({
    onError: () => { invalid = true; },
  }).parseFromString(raw, "application/xml");
  if (invalid || !doc?.documentElement || doc.documentElement.tagName !== expectedRoot ||
      doc.documentElement.namespaceURI || doc.getElementsByTagName("parsererror").length > 0 ||
      doc.getElementsByTagNameNS(XMLDSIG, "Signature").length > 0) {
    throw new DgiiSignatureError("XML_RAIZ_O_FIRMA_INVALIDA");
  }
  return doc;
}

/** Equivalente a XmlDocument.PreserveWhitespace=false usado en la prueba DGII aceptada. */
function stripOnlyWhitespace(doc: ReturnType<typeof parseSafeXml>) {
  const nodes = [doc.documentElement];
  while (nodes.length) {
    const node = nodes.pop()!;
    for (let child = node.firstChild; child;) {
      const next = child.nextSibling;
      if (child.nodeType === 3 && !(child.nodeValue || "").trim()) node.removeChild(child);
      else if (child.nodeType === 1) nodes.push(child as typeof doc.documentElement);
      child = next;
    }
  }
}

export type DgiiP12Signer = {
  sign(xml: string, root: DocumentRoot): string;
  readonly certificateFingerprint: string;
  readonly certificateExpiresAt: string;
};

/** Cargar P12 en memoria, identificar par clave/certificado por clave pública, verificar vigencia. */
export async function loadDgiiSignerFromP12(p12Path: string, password: string): Promise<DgiiP12Signer> {
  if (!p12Path || !password) throw new DgiiSignatureError("CERTIFICADO_NO_CONFIGURADO");
  let raw: Buffer;
  try { raw = await readFile(p12Path); }
  catch { throw new DgiiSignatureError("CERTIFICADO_NO_DISPONIBLE"); }
  if (!raw.length || raw.length > MAX_P12_BYTES) throw new DgiiSignatureError("CERTIFICADO_TAMANO_INVALIDO");
  let privatePem = "";
  let certPem = "";
  try {
    const asn1 = forge.asn1.fromDer(raw.toString("binary"));
    const p12 = forge.pkcs12.pkcs12FromAsn1(asn1, false, password);
    const keyBags = [
      ...(p12.getBags({ bagType: forge.pki.oids.pkcs8ShroudedKeyBag })[forge.pki.oids.pkcs8ShroudedKeyBag] ?? []),
      ...(p12.getBags({ bagType: forge.pki.oids.keyBag })[forge.pki.oids.keyBag] ?? []),
    ].filter(bag => bag.key);
    const certBags = (p12.getBags({ bagType: forge.pki.oids.certBag })[forge.pki.oids.certBag] ?? []).filter(bag => bag.cert);
    // No elegir a ciegas el primer certificado (un P12 puede tener intermediarios).
    for (const bag of keyBags) {
      const pem = forge.pki.privateKeyToPem(bag.key!);
      const privateSpki = createPublicKey(createPrivateKey(pem)).export({ type: "spki", format: "der" });
      for (const certBag of certBags) {
        const cert = forge.pki.certificateToPem(certBag.cert!);
        const publicSpki = new X509Certificate(cert).publicKey.export({ type: "spki", format: "der" });
        if (Buffer.from(privateSpki).equals(Buffer.from(publicSpki))) { privatePem = pem; certPem = cert; break; }
      }
      if (privatePem) break;
    }
  } catch { throw new DgiiSignatureError("CERTIFICADO_P12_INVALIDO_O_CLAVE_INCORRECTA"); }
  if (!privatePem || !certPem) throw new DgiiSignatureError("CERTIFICADO_SIN_PAR_CLAVE_CERTIFICADO");
  const certificate = new X509Certificate(certPem);
  if (Date.now() < Date.parse(certificate.validFrom) || Date.now() >= Date.parse(certificate.validTo)) {
    throw new DgiiSignatureError("CERTIFICADO_NO_VIGENTE");
  }
  if (certificate.subject === certificate.issuer || certificate.publicKey.asymmetricKeyType !== "rsa" ||
      (certificate.publicKey.asymmetricKeyDetails?.modulusLength ?? 0) < 2048) {
    throw new DgiiSignatureError("CERTIFICADO_RSA_AUTORIZADO_REQUERIDO");
  }
  const fingerprint = certificate.fingerprint256.replace(/:/g, "").toUpperCase();
  const certBody = certPem.replace(/-----BEGIN CERTIFICATE-----|-----END CERTIFICATE-----|\s/g, "");

  function sign(xml: string, root: DocumentRoot): string {
    const doc = parseSafeXml(xml, root);
    if (root === "SemillaModel") {
      stripOnlyWhitespace(doc);
      if (!doc.getElementsByTagName("valor").item(0)?.textContent || !doc.getElementsByTagName("fecha").item(0)?.textContent) {
        throw new DgiiSignatureError("SEMILLA_INCOMPLETA");
      }
    }
    const prepared = new XMLSerializer().serializeToString(doc);
    const signature = new SignedXml({
      privateKey: privatePem, publicCert: certPem,
      signatureAlgorithm: RSA_SHA256, canonicalizationAlgorithm: C14N,
      getKeyInfoContent: () => `<X509Data><X509Certificate>${certBody}</X509Certificate></X509Data>`,
    });
    signature.addReference({ xpath: "/*", transforms: [ENV], digestAlgorithm: SHA256, isEmptyUri: true });
    signature.computeSignature(prepared, { location: { reference: "/*", action: "append" } });
    const result = signature.getSignedXml();
    // Verificar en los bytes que devolveremos a DGII, sin reformatar después de firmar.
    const verifyDoc = new DOMParser().parseFromString(result, "application/xml");
    const signatures = verifyDoc.getElementsByTagNameNS(XMLDSIG, "Signature");
    if (!verifyDoc.documentElement || verifyDoc.documentElement.tagName !== root || signatures.length !== 1) {
      throw new DgiiSignatureError("FIRMA_XMLDSIG_NO_GENERADA");
    }
    const verifier = new SignedXml({ publicCert: certPem });
    // xml-crypto usa Node del DOM web en sus tipos; @xmldom aporta el nodo equivalente en runtime.
    verifier.loadSignature(signatures.item(0)! as unknown as Parameters<SignedXml["loadSignature"]>[0]);
    if (!verifier.checkSignature(result)) throw new DgiiSignatureError("FIRMA_XMLDSIG_NO_VERIFICABLE");
    return result;
  }
  return Object.freeze({ sign, certificateFingerprint: fingerprint, certificateExpiresAt: certificate.validTo });
}

/** Carga credenciales solo en el backend; nunca se expone ruta, contraseña ni clave. */
export async function createConfiguredSigner(): Promise<DgiiP12Signer> {
  return loadDgiiSignerFromP12(
    process.env.FISCAL_DGII_P12_PATH ?? "",
    process.env.FISCAL_DGII_P12_PASSWORD ?? "",
  );
}
