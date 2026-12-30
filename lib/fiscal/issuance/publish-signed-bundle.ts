import 'server-only';
import {Types} from 'mongoose';
import {connectDB} from '@/lib/db';
import {runTransaction,TransactionOutcomeUnknownError} from '@/lib/db-transaction';
import {FiscalInvoice} from '@/models/fiscal-invoice.model';
import {FiscalOutbox} from '@/models/fiscal-outbox.model';
import {FiscalSequenceReservation} from '@/models/fiscal-sequence-reservation.model';
import {FiscalSequenceRange} from '@/models/fiscal-sequence-range.model';
import {FiscalEvent} from '@/models/fiscal-event.model';
import {serializeSnapshot} from '../core/snapshot';
import {assertH3OfflineMode,buildSignedTestecfBundle} from './signed-bundle';
/** Integra firma/persistencia con la reserva H1: sin endpoint HTTP ni conexión DGII.
 * NO lo invoca ninguna pantalla. H4 añadirá el workflow de emisión.
 */
function civilNow(){const parts=new Intl.DateTimeFormat('en-GB',{timeZone:'America/Santo_Domingo',year:'numeric',month:'2-digit',day:'2-digit',hour:'2-digit',minute:'2-digit',second:'2-digit',hourCycle:'h23'}).formatToParts(new Date());const p=Object.fromEntries(parts.map(x=>[x.type,x.value]));return {issuedOn:`${p.year}-${p.month}-${p.day}`,signedAt:`${p.day}-${p.month}-${p.year} ${p.hour}:${p.minute}:${p.second}`};}
export async function signReservedTestecfInvoiceOffline(input:{invoiceId:string;actorId:string;issuerAddress:string;paymentType:'1'|'2';dueOn?:string;itemKindByLine?:Record<string,'1'|'2'>}){
 assertH3OfflineMode();
 if(!/^[a-f0-9]{24}$/i.test(input.invoiceId)||!input.actorId||input.actorId.length>120)throw new Error('H3_SOLICITUD_INVALIDA');
 await connectDB();const invoiceId=new Types.ObjectId(input.invoiceId);
 const invoice=await FiscalInvoice.findById(invoiceId).select('+snapshotJson +xmlObjectKey +printObjectKey +rfceObjectKey').lean();
 if(!invoice||invoice.environment!=='sandbox'||invoice.transmission!=='prepared'||invoice.fiscalStatus!=='unverified'||!invoice.encf||invoice.xmlObjectKey||invoice.printObjectKey)throw new Error('H3_FACTURA_NO_LISTA');
 if(invoice.type!=='E31'&&invoice.type!=='E32')throw new Error('H3_TIPO_NO_IMPLEMENTADO');
 const [reservation,outbox,range]=await Promise.all([
  FiscalSequenceReservation.findOne({invoiceId}).lean(),
  FiscalOutbox.findOne({invoiceId}).lean(),
  FiscalSequenceReservation.findOne({invoiceId}).lean().then(r=>r?FiscalSequenceRange.findById(r.rangeId).lean():null),
 ]);
 const nowForExpiry=civilNow().issuedOn;
 if(range && ((range.validFrom&&range.validFrom>nowForExpiry)||(range.expiresOn&&range.expiresOn<nowForExpiry)))throw new Error('H3_RANGO_FUERA_VIGENCIA');
 if(!reservation||reservation.environment!=='testecf'||reservation.state!=='reserved'||reservation.encf!==invoice.encf||
    reservation.type!==invoice.type||reservation.issuerTaxId!==invoice.issuerTaxId||
    outbox?.status!=='blocked'||outbox.attempts!==0||!range||range.state!=='active'||!range.authorizationVerified||!range.reconciled)throw new Error('H3_RESERVA_NO_AUTORIZADA');
 const earlier=await FiscalSequenceReservation.exists({environment:'testecf',issuerTaxId:invoice.issuerTaxId,type:invoice.type,
  sequenceNumber:{$lt:reservation.sequenceNumber},state:'reserved'});
 if(earlier)throw new Error('H3_ORDEN_DE_FIRMA_PENDIENTE');
 const parsed=serializeSnapshot(JSON.parse(invoice.snapshotJson));
 if(parsed.hash!==invoice.snapshotHash||parsed.snapshot.issuer.taxId!==invoice.issuerTaxId||parsed.snapshot.type!==invoice.type||
  reservation.snapshotHash!==invoice.snapshotHash)throw new Error('H3_SNAPSHOT_INMUTABLE_INVALIDO');
 const now=civilNow();
 const bundle=await buildSignedTestecfBundle(parsed.snapshot,{environment:'testecf',type:invoice.type,
  issuerTaxId:invoice.issuerTaxId,encf:invoice.encf,snapshotHash:parsed.hash,state:'reserved'},
  {...now,encf:invoice.encf,issuerAddress:input.issuerAddress,paymentType:input.paymentType,dueOn:input.dueOn,itemKindByLine:input.itemKindByLine});
 const replay=async()=>{
  const [r,i]=await Promise.all([FiscalSequenceReservation.findOne({invoiceId}).lean(),FiscalInvoice.findById(invoiceId).select('+xmlObjectKey +printObjectKey +rfceObjectKey').lean()]);
  return r?.state==='signed' && r.signedXmlSha256===bundle.ecf.sha256&&i?.xmlObjectKey===bundle.ecf.key&&i?.printObjectKey===bundle.pdf.key&&(i?.rfceObjectKey??null)===(bundle.rfce?.key??null);
 };
 try{
  await runTransaction('fiscal.artifacts.sign.testecf',async session=>{
   const [r,i,o]=await Promise.all([
    FiscalSequenceReservation.findOne({invoiceId}).session(session).lean(),
    FiscalInvoice.findById(invoiceId).select('+xmlObjectKey +printObjectKey +rfceObjectKey').session(session).lean(),
    FiscalOutbox.findOne({invoiceId}).session(session).lean(),
   ]);
   if(!r||r.state!=='reserved'||r.encf!==bundle.encf||!i||i.encf!==bundle.encf||i.xmlObjectKey||i.printObjectKey||i.rfceObjectKey||
      i.version!==invoice.version||o?.status!=='blocked')throw new Error('H3_CAMBIO_CONCURRENTE');
   const a=await FiscalSequenceReservation.updateOne({_id:r._id,state:'reserved'},{$set:{state:'signed',signedXmlSha256:bundle.ecf.sha256}},{session});
   const b=await FiscalInvoice.updateOne({_id:invoiceId,version:i.version,transmission:'prepared',fiscalStatus:'unverified'},
    {$set:{xmlObjectKey:bundle.ecf.key,printObjectKey:bundle.pdf.key,...(bundle.rfce?{rfceObjectKey:bundle.rfce.key}:{})},$inc:{version:1}},{session});
   if(a.modifiedCount!==1||b.modifiedCount!==1)throw new Error('H3_ACTUALIZACION_NO_ATOMICA');
   await FiscalEvent.create([{invoiceId,version:i.version+1,action:'artifact_signed',actorId:input.actorId,code:'H3_OFFLINE_TESTECF'}],{session});
  });
 }catch(error){if(error instanceof TransactionOutcomeUnknownError || (error as {code?:number}|null)?.code===11000){if(await replay())return {...bundle,replayed:true};}
  throw error;
 }
 return {...bundle,replayed:false};
}
