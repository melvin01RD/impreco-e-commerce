import { test } from "node:test";
import assert from "node:assert/strict";
import { X509Certificate } from "node:crypto";
import forge from "node-forge";
import { SignedXml } from "xml-crypto";
import { manualInput, manualOrder } from "./manual-fixtures";
import { buildOrderSnapshot } from "../../lib/fiscal/manual/snapshot";
import { buildE32ForSigning } from "../../lib/fiscal/issuance/e32-unsigned";
import { verifyCaseE32 } from "../../lib/fiscal/providers/dgii/verify-case-e32";

const XMLDSIG = "http://www.w3.org/2000/09/xmldsig#";

test("vinculación E32 requiere firma auténtica y datos idénticos al expediente; no comunica con DGII", () => {
  const snapshot = buildOrderSnapshot(manualOrder(), manualInput()).snapshot;
  const unsigned = buildE32ForSigning(snapshot, { encf:"E320000000999",issuerAddress:"Calle ficticia de pruebas 123",
    issuedOn:"2026-12-05",signedAt:"05-12-2026 12:00:00",paymentType:"1" });
  const keys = forge.pki.rsa.generateKeyPair(2048);
  const certificate = forge.pki.createCertificate();
  certificate.publicKey = keys.publicKey;
  certificate.serialNumber = "01";
  certificate.validity.notBefore = new Date(Date.now()-3600_000);
  certificate.validity.notAfter = new Date(Date.now()+3600_000);
  certificate.setSubject([{name:"commonName",value:"Emisor prueba"}]);
  certificate.setIssuer([{name:"commonName",value:"Autoridad de prueba"}]);
  certificate.sign(keys.privateKey,forge.md.sha256.create());
  const pem=forge.pki.certificateToPem(certificate);
  const certBody=pem.replace(/-----BEGIN CERTIFICATE-----|-----END CERTIFICATE-----|\s/g,"");
  const signed=new SignedXml({
    privateKey:forge.pki.privateKeyToPem(keys.privateKey),publicCert:pem,
    signatureAlgorithm:"http://www.w3.org/2001/04/xmldsig-more#rsa-sha256",
    canonicalizationAlgorithm:"http://www.w3.org/TR/2001/REC-xml-c14n-20010315",
    getKeyInfoContent:()=>`<X509Data><X509Certificate>${certBody}</X509Certificate></X509Data>`,
  });
  signed.addReference({xpath:"/*",transforms:[`${XMLDSIG}enveloped-signature`],
    digestAlgorithm:"http://www.w3.org/2001/04/xmlenc#sha256",isEmptyUri:true});
  signed.computeSignature(unsigned,{location:{reference:"/*",action:"append"}});
  const xml=signed.getSignedXml();
  const fingerprint=new X509Certificate(pem).fingerprint256.replace(/:/g,"");
  const verified=verifyCaseE32(xml,snapshot,fingerprint);
  assert.equal(verified.encf,"E320000000999");
  assert.equal(verified.issuerTaxId,"000000000");
  assert.equal(verified.total,"118.00");
  assert.equal(verified.securityCode.length,6);
  assert.throws(()=>verifyCaseE32(xml,snapshot,"F".repeat(64)), /CERTIFICADO_DISTINTO/);
  assert.throws(()=>verifyCaseE32(xml.replace("118.00","119.00"),snapshot,fingerprint), /FIRMA_CRIPTOGRAFICA_INVALIDA/);
  assert.throws(()=>verifyCaseE32(xml,{...snapshot,totals:{...snapshot.totals,total:"119.00"}},fingerprint), /IMPORTES_NO_COINCIDEN/);
});
