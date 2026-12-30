import 'server-only';
import type {FiscalSnapshot} from '../core/snapshot';
import {serializeSnapshot} from '../core/snapshot';
import {prepareUnsignedSalesEcf,type SalesEcfSigningData} from './ecf-sales';
import {assertUnsignedEcfGrammar,assertDgiiXsd} from './validate-xsd';
import {createConfiguredSigner} from '../providers/dgii/pkcs12-signer';
import {buildUnsignedRfceFromSignedE32} from './rfce-unsigned';
import {inspectTrustedSignedEcf} from '../representation/signed-ecf';
import {renderTestecfFiscalPdf} from '../representation/pdf-testecf';
import {storePrivateArtifact} from '../artifacts/private-store';

export type H3ReservationProof={environment:'testecf';type:'E31'|'E32';issuerTaxId:string;encf:string;snapshotHash:string;state:'reserved';};
/** Todos los modos distintos de desarrollo/TesteCF bloqueados, aunque se invoque internamente. */
export function assertH3OfflineMode(){
 if(process.env.NODE_ENV!=='development'||process.env.FISCAL_H3_DOCUMENTS_ENABLED!=='true'||
   process.env.FISCAL_DGII_TRANSMIT!=='false'||process.env.FISCAL_DGII_NETWORK==='true')
    throw new Error('H3_MODO_DESHABILITADO');
}
export async function buildSignedTestecfBundle(snapshot:FiscalSnapshot,proof:H3ReservationProof,data:SalesEcfSigningData){
 assertH3OfflineMode();
 const canonical=serializeSnapshot(snapshot);
 if(proof.environment!=='testecf'||proof.state!=='reserved'||
    proof.type!==snapshot.type||proof.issuerTaxId!==snapshot.issuer.taxId||
    proof.encf!==data.encf||proof.snapshotHash!==canonical.hash)throw new Error('H3_RESERVA_SNAPSHOT_NO_COINCIDE');
 const prepared=prepareUnsignedSalesEcf(canonical.snapshot,data);
 await assertUnsignedEcfGrammar(prepared.xml);
 const signer=await createConfiguredSigner();
 const signedEcf=signer.sign(prepared.xml,'ECF');
 await assertDgiiXsd(signedEcf,'ECF');
 const meta=inspectTrustedSignedEcf(signedEcf,signer.certificateFingerprint,canonical.snapshot);
 if(meta.encf!==proof.encf||meta.channel!==prepared.channel)throw new Error('H3_FIRMA_METADATA_NO_COINCIDE');
 let signedRfce:string|undefined;
 if(meta.channel==='RFCE'){
  const rfce=buildUnsignedRfceFromSignedE32(signedEcf);
  if(rfce.encf!==meta.encf||rfce.issuerTaxId!==meta.issuerTaxId||rfce.securityCode!==meta.securityCode)throw new Error('H3_RFCE_NO_CONCILIA');
  signedRfce=signer.sign(rfce.unsignedXml,'RFCE');
  await assertDgiiXsd(signedRfce,'RFCE');
 }
 const pdf=await renderTestecfFiscalPdf(canonical.snapshot,meta);
 if(pdf.subarray(0,5).toString('ascii')!=='%PDF-')throw new Error('H3_PDF_INVALIDO');
 // Los tres archivos son inmutables y privados; nunca se crean URLs públicas.
 const ecfStore=await storePrivateArtifact('xml',signedEcf);
 const rfceStore=signedRfce?await storePrivateArtifact('xml',signedRfce):null;
 const pdfStore=await storePrivateArtifact('pdf',pdf);
 return Object.freeze({type:meta.encf.slice(0,3),encf:meta.encf,channel:meta.channel,qrUrl:meta.qrUrl,
  securityCode:meta.securityCode,certificateFingerprint:meta.certificateFingerprint,
  issuedOn:meta.issuedOn,signedAt:meta.signedAt,ecf:ecfStore,rfce:rfceStore,pdf:pdfStore,
  state:'offline_signed_not_sent' as const,snapshotHash:canonical.hash});
}
