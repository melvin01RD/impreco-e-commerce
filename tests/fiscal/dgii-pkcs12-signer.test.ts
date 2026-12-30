import { test } from "node:test";
import assert from "node:assert/strict";
import { mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import forge from "node-forge";
import { DOMParser } from "@xmldom/xmldom";
import { SignedXml } from "xml-crypto";
import { loadDgiiSignerFromP12 } from "../../lib/fiscal/providers/dgii/pkcs12-signer";
import { buildUnsignedRfceFromSignedE32 } from "../../lib/fiscal/issuance/rfce-unsigned";

// El test usa un P12 inventado en memoria. No requiere el P12 de Corotos ni llama a DGII.
test("P12 local genera XMLDSig RSA-SHA256, referencia URI vacía y firma verificable", async () => {
  const keys = forge.pki.rsa.generateKeyPair(2048);
  const cert = forge.pki.createCertificate();
  cert.publicKey = keys.publicKey;
  cert.serialNumber = "01";
  cert.validity.notBefore = new Date(Date.now() - 3600_000);
  cert.validity.notAfter = new Date(Date.now() + 3600_000);
  cert.setSubject([{ name: "commonName", value: "Impreco Prueba" }]);
  cert.setIssuer([{ name: "commonName", value: "Emisor de pruebas diferente" }]);
  cert.sign(keys.privateKey, forge.md.sha256.create());
  const p12 = forge.pkcs12.toPkcs12Asn1(keys.privateKey, [cert], "password-only-for-test", { algorithm: "3des" });
  const folder = await mkdtemp(join(tmpdir(), "impreco-dgii-p12-"));
  const file = join(folder, "synthetic.p12");
  try {
    await writeFile(file, Buffer.from(forge.asn1.toDer(p12).getBytes(), "binary"));
    const signer = await loadDgiiSignerFromP12(file, "password-only-for-test");
    const signed = signer.sign("<SemillaModel>\n  <valor>abc</valor>\n  <fecha>2026-12-04</fecha>\n</SemillaModel>", "SemillaModel");
    assert.match(signed, /<Signature/);
    assert.match(signed, /URI=""/);
    assert.match(signed, /xml-c14n-20010315/);
    assert.match(signed, /rsa-sha256/);
    const dom = new DOMParser().parseFromString(signed, "text/xml");
    const sig = dom.getElementsByTagNameNS("http://www.w3.org/2000/09/xmldsig#", "Signature").item(0);
    assert.ok(sig);
    const verifier = new SignedXml({ publicCert: forge.pki.certificateToPem(cert) });
    // xml-crypto usa Node del DOM web en sus tipos; @xmldom aporta el nodo equivalente en runtime.
    verifier.loadSignature(sig as unknown as Parameters<SignedXml["loadSignature"]>[0]);
    assert.equal(verifier.checkSignature(signed), true);
    let tamperedValid = false;
    try { tamperedValid = verifier.checkSignature(signed.replace("abc", "DEF")); }
    catch { /* los verificadores pueden lanzar en una firma manipulada */ }
    assert.equal(tamperedValid, false);
    const baseEcf = `<ECF><Encabezado><Version>1.0</Version><IdDoc><TipoeCF>32</TipoeCF><eNCF>E320000000999</eNCF><TipoIngresos>01</TipoIngresos><TipoPago>1</TipoPago></IdDoc><Emisor><RNCEmisor>000000000</RNCEmisor><RazonSocialEmisor>Emisor sintetico</RazonSocialEmisor><FechaEmision>04-12-2026</FechaEmision></Emisor><Comprador/><Totales><MontoGravadoTotal>349.00</MontoGravadoTotal><MontoGravadoI1>349.00</MontoGravadoI1><TotalITBIS>62.82</TotalITBIS><TotalITBIS1>62.82</TotalITBIS1><MontoTotal>411.82</MontoTotal></Totales></Encabezado><FechaHoraFirma>04-12-2026 12:00:00</FechaHoraFirma></ECF>`;
    const e32Signed = signer.sign(baseEcf, "ECF");
    const rfce = buildUnsignedRfceFromSignedE32(e32Signed);
    assert.equal(rfce.encf, "E320000000999");
    assert.equal(rfce.issuerTaxId, "000000000");
    assert.equal(rfce.total, "411.82");
    assert.equal(rfce.securityCode.length, 6);
    const rfceSigned = signer.sign(rfce.unsignedXml, "RFCE");
    assert.match(rfceSigned, /SignatureValue/);
    assert.throws(() => buildUnsignedRfceFromSignedE32(e32Signed.replace("349.00", "350.00")));

    await assert.rejects(loadDgiiSignerFromP12(file, "wrong-password"));
  } finally { await rm(folder, { recursive: true, force: true }); }
});
