import 'server-only';
import * as z from 'zod';
import { Types } from 'mongoose';
import { connectDB } from '@/lib/db';
import { runTransaction, TransactionOutcomeUnknownError } from '@/lib/db-transaction';
import { FiscalInvoice } from '@/models/fiscal-invoice.model';
import { FiscalOutbox } from '@/models/fiscal-outbox.model';
import { FiscalEvent } from '@/models/fiscal-event.model';
import { FiscalCase } from '@/models/fiscal-case.model';
import { FiscalDgiiTestecfLink } from '@/models/fiscal-dgii-testecf-link.model';
import { FiscalIssuer } from '@/models/fiscal-issuer.model';
import { FiscalSequenceControl } from '@/models/fiscal-sequence-control.model';
import { FiscalSequenceRange } from '@/models/fiscal-sequence-range.model';
import { FiscalSequenceReservation } from '@/models/fiscal-sequence-reservation.model';
import { FiscalSequenceHistory } from '@/models/fiscal-sequence-history.model';
import { assertDbIndexes, assertInvoiceReservable, assertReplayCompatible, selectReservationCandidate } from './reservation-core.mjs';

/**
 * H1-B: Reserva transaccional para borradores internos del piloto TesteCF.
 * No hay ruta HTTP, autorización de rangos, emisión, firma ni acceso de red DGII.
 * El modelo FiscalInvoice conserva environment='sandbox' por ahora; migración de ambientes = H1-C.
 * Exige índices creados en MongoDB antes de su uso (NO ejecuta syncIndexes ni auto-reparaciones).
 */
function sequenceType(value: string): 'E31' | 'E32' | 'E33' | 'E34' {
  if (value !== 'E31' && value !== 'E32' && value !== 'E33' && value !== 'E34') {
    throw new Error('H1B_TIPO_NO_PREPARADO');
  }
  return value;
}

const inputSchema = z.object({
  environment: z.literal('testecf'),
  invoiceId: z.string().regex(/^[a-f\d]{24}$/i),
  requestId: z.string().uuid(),
}).strict();

async function checkIndexesReadOnly() {
  try {
    const [controls, reservations, history] = await Promise.all([
      FiscalSequenceControl.collection.indexes(),
      FiscalSequenceReservation.collection.indexes(),
      FiscalSequenceHistory.collection.indexes(),
    ]);
    assertDbIndexes({controls, reservations, history});
  } catch (error) {
    throw new Error('H1B_INDICES_NO_PREPARADOS', {cause: error});
  }
}

export async function reserveTestecfSequence(raw: unknown, actorId: string) {
  if (!actorId || actorId.length > 120) throw new Error('H1B_ACTOR_REQUERIDO');
  const input = inputSchema.parse(raw);
  await connectDB();
  await checkIndexesReadOnly();

  // Día fiscal calculado por el servidor en horario de República Dominicana; no confiamos en fechas del cliente.
  const todayParts = new Intl.DateTimeFormat('en-US', {
    timeZone: 'America/Santo_Domingo', year:'numeric', month:'2-digit', day:'2-digit',
  }).formatToParts(new Date());
  const byType = Object.fromEntries(todayParts.map(part => [part.type, part.value]));
  const todayIso = `${byType.year}-${byType.month}-${byType.day}`;
  const invoiceId = new Types.ObjectId(input.invoiceId);
  const replay = async () => {
    const invoice = await FiscalInvoice.findById(invoiceId).lean();
    if (!invoice) throw new Error('H1B_FACTURA_NO_ENCONTRADA');
    const identity = { environment: input.environment, issuerTaxId: invoice.issuerTaxId, type: sequenceType(invoice.type) };
    const wanted = { ...identity, invoiceId: String(invoiceId), operationKey: invoice.operationKey,
      snapshotHash: invoice.snapshotHash, requestId: input.requestId };
    const existing = await FiscalSequenceReservation.findOne({ $or: [
      { invoiceId },
      { environment: input.environment, issuerTaxId: invoice.issuerTaxId, operationKey: invoice.operationKey },
      { environment: input.environment, issuerTaxId: invoice.issuerTaxId, requestId: input.requestId },
    ] }).lean();
    return { invoice, identity, result: assertReplayCompatible(existing, wanted) };
  };

  const before = await replay();
  if (before.result) return before.result;
  // Solo tipos de la primera fase; no se admite una reserva de factura real de producción.
  assertInvoiceReservable(before.invoice, before.identity);

  try {
    return await runTransaction('fiscal.sequence.reserve.testecf', async session => {
      const invoice = await FiscalInvoice.findById(invoiceId).session(session).lean();
      if (!invoice) throw new Error('H1B_FACTURA_NO_ENCONTRADA');
      const identity = {environment: input.environment, issuerTaxId: invoice.issuerTaxId, type: sequenceType(invoice.type)};
      const existing = await FiscalSequenceReservation.findOne({$or: [
        {invoiceId},
        {environment: input.environment, issuerTaxId: invoice.issuerTaxId, operationKey: invoice.operationKey},
        {environment: input.environment, issuerTaxId: invoice.issuerTaxId, requestId: input.requestId},
      ]}).session(session).lean();
      const matched = assertReplayCompatible(existing, {...identity, invoiceId: String(invoiceId), operationKey: invoice.operationKey, snapshotHash: invoice.snapshotHash, requestId: input.requestId});
      if (matched) return matched;
      assertInvoiceReservable(invoice, identity);

      const outbox = await FiscalOutbox.findOne({invoiceId}).session(session).lean();
      if (!outbox || outbox.status !== 'blocked' || outbox.attempts !== 0) throw new Error('H1B_OUTBOX_NO_BLOQUEADO');
      const issuer = await FiscalIssuer.findOne({environment: 'testecf', issuerTaxId: invoice.issuerTaxId}).session(session).lean();
      if (!issuer || issuer.status !== 'verified') throw new Error('H1B_EMISOR_NO_VERIFICADO');
      const control = await FiscalSequenceControl.findOne(identity).session(session).lean();
      if (!control || control.state !== 'ready') throw new Error('H1B_CONTROL_NO_AUTORIZADO');

      // Nunca numerar de nuevo un pedido con aceptación anterior en el flujo de prueba.
      if (invoice.sourceKind === 'order' && /^[a-f\d]{24}$/i.test(invoice.sourceId)) {
        const oldCase = await FiscalCase.findOne({orderId: new Types.ObjectId(invoice.sourceId), issuerTaxId: invoice.issuerTaxId}).select('_id').session(session).lean();
        if (oldCase && await FiscalDgiiTestecfLink.exists({caseId: oldCase._id}).session(session)) {
          throw new Error('H1B_PEDIDO_YA_ACEPTADO_EN_TESTECF');
        }
      }

      const available = await FiscalSequenceRange.find({...identity, state: 'active'}).sort({startNumber: 1, _id: 1}).session(session).lean();
      const chosen = selectReservationCandidate(available, identity, todayIso);
      const rangeObjectId = new Types.ObjectId(chosen.rangeId);
      // Importaciones del historial deben conciliarse antes de activar rangos; defensa adicional.
      const historical = await FiscalSequenceHistory.exists({...identity, encf: chosen.encf}).session(session);
      const linked = await FiscalDgiiTestecfLink.exists({environment:'testecf', issuerTaxId:invoice.issuerTaxId, encf: chosen.encf}).session(session);
      if (historical || linked) throw new Error('H1B_NUMERO_OCUPADO_EN_HISTORICO');

      // Una misma fila de control serializa todas las reservas de un emisor/tipo/ambiente.
      const lock = await FiscalSequenceControl.updateOne({...identity, state:'ready', version: control.version}, {$inc:{version:1}}, {session});
      if (lock.modifiedCount !== 1) throw new Error('H1B_CONTROL_EN_CONFLICTO');
      const advanced = await FiscalSequenceRange.updateOne({_id:rangeObjectId, ...identity, state:'active', nextNumber: chosen.sequenceNumber}, {$inc:{nextNumber:1}}, {session});
      if (advanced.modifiedCount !== 1) throw new Error('H1B_RANGO_EN_CONFLICTO');

      const [reservation] = await FiscalSequenceReservation.create([{
        ...identity, rangeId: rangeObjectId, sequenceNumber: chosen.sequenceNumber, encf: chosen.encf,
        invoiceId, operationKey:invoice.operationKey, snapshotHash:invoice.snapshotHash,
        requestId:input.requestId, createdBy:actorId, state:'reserved',
      }], {session});
      const changed = await FiscalInvoice.updateOne({_id:invoiceId, environment:'sandbox', issuerTaxId:invoice.issuerTaxId, type:invoice.type,
        encf:{$exists:false}, version:invoice.version, transmission:'prepared', fiscalStatus:'unverified'},
        {$set:{encf:chosen.encf}, $inc:{version:1}}, {session});
      if (changed.modifiedCount !== 1) throw new Error('H1B_FACTURA_CAMBIO_DURANTE_RESERVA');
      await FiscalEvent.create([{invoiceId, version:invoice.version+1, action:'sequence_reserved', actorId, code:'H1B_TESTECF'}],{session});
      return {id:String(reservation._id), encf:chosen.encf, sequenceNumber:chosen.sequenceNumber,
        rangeId:chosen.rangeId, state:'reserved', replayed:false};
    });
  } catch (error) {
    if (error instanceof TransactionOutcomeUnknownError || (error as {code?:number} | null)?.code === 11000) {
      const after = await replay();
      if (after.result) return after.result;
    }
    throw error; // Nunca reintenta ciegamente ni asume éxito en un commit incierto.
  }
}
