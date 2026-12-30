import 'server-only';
import * as z from 'zod';
import {Types} from 'mongoose';
import {connectDB} from '@/lib/db';
import {runTransaction,TransactionOutcomeUnknownError} from '@/lib/db-transaction';
import {FiscalIssuer} from '@/models/fiscal-issuer.model';
import {FiscalIssuerReview} from '@/models/fiscal-issuer-review.model';
import {FiscalSequenceRange} from '@/models/fiscal-sequence-range.model';
import {FiscalSequenceControl} from '@/models/fiscal-sequence-control.model';
import {FiscalSequenceHistory} from '@/models/fiscal-sequence-history.model';
import {FiscalSequenceReservation} from '@/models/fiscal-sequence-reservation.model';
import {FiscalSequenceReview} from '@/models/fiscal-sequence-review.model';
import {FiscalDgiiTestecfLink} from '@/models/fiscal-dgii-testecf-link.model';
import {assertDbIndexes} from './reservation-core.mjs';
import {planRangeActivation,validateExternalHistoryBatch,approvalEnabled} from './approval-core.mjs';

const sha=z.string().regex(/^[a-f0-9]{64}$/);
const issuerTaxId=z.string().regex(/^(\d{9}|\d{11})$/);
const rangeId=z.string().regex(/^[a-f0-9]{24}$/i);
const id=z.object({environment:z.literal('testecf'),issuerTaxId,type:z.enum(['E31','E32','E33','E34'])}).strict();
const issuerReviewSchema=z.object({environment:z.literal('testecf'),issuerTaxId,
 authorizationSha256:sha,attestation:z.literal('CONFIRMO_EMISOR_AUTORIZADO_EN_DGII'),
 officialVerificationCompleted:z.literal(true)}).strict();
const historySchema=id.extend({rangeId,source:z.enum(['previous-system','dgii-confirmed','manual-evidence']),
 evidenceSha256:sha,encfs:z.array(z.string()).min(1).max(500)}).strict();
const activateSchema=id.extend({rangeId,authorizationSha256:sha,ownershipSha256:sha,reconciliationSha256:sha,
 attestation:z.literal('CONFIRMO_CONCILIACION_COMPLETA_Y_AUTORIZACION_DGII'),externalSystemsReviewed:z.literal(true),
 dgiiRangeVerified:z.literal(true),exclusiveOwnershipConfirmed:z.literal(true)}).strict();
function assertAllowed() {
 if(!approvalEnabled({flag:process.env.FISCAL_H1_APPROVAL_ENABLED,nodeEnv:process.env.NODE_ENV,
 dbName:process.env.MONGODB_DB_NAME,dgiiTransmit:process.env.FISCAL_DGII_TRANSMIT,network:process.env.FISCAL_DGII_NETWORK}))
   throw new Error('H1_APPROVAL_GATE_CERRADO');
}
function todayIso(){const parts=new Intl.DateTimeFormat('en-US',{timeZone:'America/Santo_Domingo',year:'numeric',month:'2-digit',day:'2-digit'}).formatToParts(new Date());const p=Object.fromEntries(parts.map(x=>[x.type,x.value]));return `${p.year}-${p.month}-${p.day}`;}
function checkActor(actorId:string){if(!actorId||actorId.length>120)throw new Error('H1_REVISOR_REQUERIDO');}
async function assertRequiredIndexes(){
 const [controls,reservations,history]=await Promise.all([FiscalSequenceControl.collection.indexes(),FiscalSequenceReservation.collection.indexes(),FiscalSequenceHistory.collection.indexes()]);
 assertDbIndexes({controls,reservations,history});
}
/** Declaración de revisión humana, nunca certificación automática. Dev/TesteCF solamente. */
export async function reviewIssuerTestecf(raw:unknown,actorId:string){
 checkActor(actorId);assertAllowed();const input=issuerReviewSchema.parse(raw);await connectDB();await assertRequiredIndexes();
 const read=async()=>{const issuer=await FiscalIssuer.findOne({environment:'testecf',issuerTaxId:input.issuerTaxId}).lean();
  if(issuer?.status==='verified'&&issuer.verifiedBy===actorId){const review=await FiscalIssuerReview.findOne({environment:'testecf',issuerTaxId:input.issuerTaxId}).lean();if(review?.authorizationSha256===input.authorizationSha256)return {issuerTaxId:input.issuerTaxId,status:'verified' as const,replayed:true};}return null;};
 const already=await read();if(already)return already;
 try{return await runTransaction('fiscal.sequence.issuer.review',async session=>{
  const issuer=await FiscalIssuer.findOne({environment:'testecf',issuerTaxId:input.issuerTaxId}).session(session).lean();
  if(!issuer||issuer.status!=='draft'||issuer.createdBy===actorId||!issuer.authorizationReference)throw new Error('H1_EMISOR_REVISABLE_NO_DISPONIBLE');
  const changed=await FiscalIssuer.updateOne({_id:issuer._id,status:'draft'},{$set:{status:'verified',verifiedBy:actorId,verifiedAt:new Date()}},{session});
  if(changed.modifiedCount!==1)throw new Error('H1_EMISOR_CAMBIO_CONCURRENTE');
  await FiscalIssuerReview.create([{environment:'testecf',issuerTaxId:input.issuerTaxId,reviewedBy:actorId,
    authorizationSha256:input.authorizationSha256,reference:issuer.authorizationReference,reviewedAt:new Date()}],{session});
  return {issuerTaxId:input.issuerTaxId,status:'verified' as const,replayed:false};
 });}catch(error){if(error instanceof TransactionOutcomeUnknownError||(error as {code?:number} | null)?.code===11000){const after=await read();if(after)return after;}throw error;}
}
/** Importar historial EXTERNO sin asignar nuevo e-NCF. Lotes revisados <=500. */
export async function importReviewedHistoryTestecf(raw:unknown,actorId:string){
 checkActor(actorId);assertAllowed();const input=historySchema.parse(raw);await connectDB();await assertRequiredIndexes();
 // El validador JavaScript devuelve objetos verificados, pero no publica
 // su estructura a TypeScript. Expresar el contrato evita any implícitos.
 type ReviewedHistory = Pick<z.infer<typeof historySchema>,
  'environment' | 'issuerTaxId' | 'type' | 'source' | 'evidenceSha256'> &
  { encf: string; sequenceNumber: number };
 const typed: ReviewedHistory[] = validateExternalHistoryBatch({...input,records:input.encfs});
 const filter={environment:'testecf' as const,issuerTaxId:input.issuerTaxId,type:input.type};
 const read=async()=>{const records=await FiscalSequenceHistory.find({...filter,encf:{$in:input.encfs}}).lean();return records.length===typed.length&&records.every(r=>r.evidenceSha256===input.evidenceSha256)?{imported:0,replayed:true}:null;};
 const existing=await read();if(existing)return existing;
 try{return await runTransaction('fiscal.sequence.history.import',async session=>{
  const range=await FiscalSequenceRange.findById(input.rangeId).session(session).lean();
  if(!range||range.environment!=='testecf'||range.issuerTaxId!==input.issuerTaxId||range.type!==input.type||range.state!=='draft')throw new Error('H1_RANGO_NO_ABIERTO_IMPORTACION');
  const control=await FiscalSequenceControl.findOne(filter).session(session).lean();
  if(!control||!['frozen','ready'].includes(control.state))throw new Error('H1_CONTROL_NO_DISPONIBLE');
  if(typed.some(entry=>entry.sequenceNumber<range.startNumber||entry.sequenceNumber>range.endNumber))throw new Error('H1_HISTORICO_FUERA_RANGO');
  const collisions=await FiscalSequenceReservation.exists({...filter,encf:{$in:input.encfs}}).session(session);
  if(collisions)throw new Error('H1_HISTORICO_RESERVA_EN_CONFLICTO');
  const prior=await FiscalSequenceHistory.find({...filter,encf:{$in:input.encfs}}).session(session).lean();
  if(prior.length){if(prior.length===typed.length&&prior.every(r=>r.evidenceSha256===input.evidenceSha256))return {imported:0,replayed:true};throw new Error('H1_HISTORICO_PARCIAL_O_DIFERENTE');}
  const lock=await FiscalSequenceControl.updateOne({...filter,version:control.version,state:control.state},{$inc:{version:1}},{session});
  if(lock.modifiedCount!==1)throw new Error('H1_CONTROL_CAMBIO_CONCURRENTE');
  await FiscalSequenceHistory.insertMany(typed.map(x=>({...x,recordedBy:actorId})),{session,ordered:true});
  await FiscalSequenceReview.create([{...filter,rangeId:range._id,event:'history_imported',actorId,importCount:typed.length,reviewedAt:new Date()}],{session});
  return {imported:typed.length,replayed:false};
 });}catch(error){if(error instanceof TransactionOutcomeUnknownError||(error as {code?:number}|null)?.code===11000){const after=await read();if(after)return after;}throw error;}
}
/** Activación DEV/TesteCF: requiere revisión humana completa; NO habilita facturación DGII. */
export async function activateReviewedRangeTestecf(raw:unknown,actorId:string){
 checkActor(actorId);assertAllowed();const input=activateSchema.parse(raw);await connectDB();await assertRequiredIndexes();
 const filter={environment:'testecf' as const,issuerTaxId:input.issuerTaxId,type:input.type};
 const read=async()=>{const r=await FiscalSequenceRange.findById(input.rangeId).lean();const review=await FiscalSequenceReview.findOne({rangeId:new Types.ObjectId(input.rangeId),event:'range_activated'}).lean();
  if(r?.state==='active'&&r.reviewedBy===actorId&&review?.authorizationSha256===input.authorizationSha256)return {id:input.rangeId,nextNumber:r.nextNumber,state:'active' as const,replayed:true};return null;};
 const before=await read();if(before)return before;
 try{return await runTransaction('fiscal.sequence.range.activation',async session=>{
  const [range,issuer,control,otherRanges,history,reservations,links]=await Promise.all([
   FiscalSequenceRange.findById(input.rangeId).session(session).lean(),
   FiscalIssuer.findOne({environment:'testecf',issuerTaxId:input.issuerTaxId}).session(session).lean(),
   FiscalSequenceControl.findOne(filter).session(session).lean(),
   FiscalSequenceRange.find(filter).session(session).lean(),
   FiscalSequenceHistory.find(filter).session(session).lean(),
   FiscalSequenceReservation.find(filter).session(session).lean(),
   FiscalDgiiTestecfLink.find({environment:'testecf',issuerTaxId:input.issuerTaxId}).select('encf').session(session).lean(),
  ]);
  const next=planRangeActivation({issuer,range,control,otherRanges,history,reservations,
   linkedEncfs:links.filter(l=>l.encf?.startsWith(input.type)).map(l=>l.encf),todayIso:todayIso(),
   evidence:{authorizationSha256:input.authorizationSha256,ownershipSha256:input.ownershipSha256,
   reconciliationSha256:input.reconciliationSha256,attestation:input.attestation,
   externalSystemsReviewed:input.externalSystemsReviewed,dgiiRangeVerified:input.dgiiRangeVerified,
   exclusiveOwnershipConfirmed:input.exclusiveOwnershipConfirmed,reviewerId:actorId}});
  const lock=await FiscalSequenceControl.updateOne({...filter,state:control!.state,version:control!.version},{$set:{state:'ready'},$inc:{version:1}},{session});
  if(lock.modifiedCount!==1)throw new Error('H1_CONTROL_EN_CONFLICTO');
  const changed=await FiscalSequenceRange.updateOne({_id:new Types.ObjectId(input.rangeId),state:'draft',...filter},
   {$set:{state:'active',nextNumber:next.nextNumber,authorizationVerified:true,exclusiveOwnershipVerified:true,reconciled:true,
     ownershipEvidenceSha256:input.ownershipSha256,reconciliationEvidenceSha256:input.reconciliationSha256,reviewedBy:actorId,reviewedAt:new Date()}},{session,runValidators:true});
  if(changed.modifiedCount!==1)throw new Error('H1_RANGO_CAMBIO_CONCURRENTE');
  await FiscalSequenceReview.create([{...filter,rangeId:new Types.ObjectId(input.rangeId),event:'range_activated',actorId,
   authorizationSha256:input.authorizationSha256,ownershipSha256:input.ownershipSha256,
   reconciliationSha256:input.reconciliationSha256,nextNumber:next.nextNumber,reviewedAt:new Date()}],{session});
  return {id:input.rangeId,nextNumber:next.nextNumber,state:'active' as const,replayed:false};
 });}catch(error){if(error instanceof TransactionOutcomeUnknownError||(error as {code?:number}|null)?.code===11000){const after=await read();if(after)return after;}throw error;}
}
