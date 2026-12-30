/** H1-B: decisiones puras. Sin E/S, DGII ni acceso a base de datos. */
import { assertPilotEnvironment, assertRnc, assertSequenceType, assertIsoDay, formatEncf, rangeAvailability } from './rules.mjs';

export function assertReservationContext({environment, issuerTaxId, type, todayIso}) {
  assertPilotEnvironment(environment);
  assertRnc(issuerTaxId);
  assertSequenceType(type);
  if (!todayIso || !assertIsoDay(todayIso)) throw new Error('H1B_FECHA_REQUERIDA');
}

/** Solo podemos asignar un e-NCF de pruebas a un borrador fiscal sin emisión previa. */
export function assertInvoiceReservable(invoice, identity) {
  if (!invoice || invoice.environment !== 'sandbox' || invoice.issuerTaxId !== identity.issuerTaxId ||
    invoice.type !== identity.type || invoice.transmission !== 'prepared' ||
    invoice.fiscalStatus !== 'unverified' || invoice.encf != null) {
    throw new Error('H1B_FACTURA_NO_RESERVABLE');
  }
  if (typeof invoice.snapshotHash !== 'string' || !/^[a-f\d]{64}$/.test(invoice.snapshotHash) ||
    typeof invoice.operationKey !== 'string' || invoice.operationKey.length === 0 || invoice.operationKey.length > 200) {
    throw new Error('H1B_IDENTIDAD_FACTURA_INVALIDA');
  }
}

export function assertReplayCompatible(existing, wanted) {
  if (!existing) return null;
  if (String(existing.invoiceId) !== String(wanted.invoiceId) ||
    existing.environment !== wanted.environment || existing.issuerTaxId !== wanted.issuerTaxId ||
    existing.type !== wanted.type || existing.operationKey !== wanted.operationKey ||
    existing.snapshotHash !== wanted.snapshotHash) {
    throw new Error('H1B_IDEMPOTENCIA_CONFLICTO');
  }
  // Un nuevo requestId para la misma operación puede devolver el e-NCF reservado.
  return { id: String(existing._id), encf: existing.encf, sequenceNumber: existing.sequenceNumber,
    rangeId: String(existing.rangeId), state: existing.state, replayed: true };
}

export function selectReservationCandidate(ranges, identity, todayIso) {
  assertReservationContext({...identity, todayIso});
  const candidates = [...ranges]
    .filter(r => r.environment === identity.environment && r.issuerTaxId === identity.issuerTaxId && r.type === identity.type)
    .filter(r => rangeAvailability(r, todayIso).available)
    .sort((a,b) => a.startNumber - b.startNumber || String(a._id).localeCompare(String(b._id)));
  if (!candidates.length) throw new Error('H1B_SIN_RANGO_AUTORIZADO_DISPONIBLE');
  const range = candidates[0];
  return { rangeId: String(range._id), sequenceNumber: range.nextNumber,
    encf: formatEncf(identity.type, range.nextNumber) };
}

export function hasExactUniqueIndex(indexes, key) {
  return indexes.some(i => i.unique === true &&
    Object.keys(i.key ?? {}).length === Object.keys(key).length &&
    Object.entries(key).every(([field, direction]) => i.key[field] === direction));
}

export function assertDbIndexes(indexesByCollection) {
  const req = {
    controls: [{environment:1,issuerTaxId:1,type:1}],
    reservations: [
      {environment:1,issuerTaxId:1,type:1,sequenceNumber:1},
      {environment:1,issuerTaxId:1,encf:1},
      {environment:1,issuerTaxId:1,operationKey:1},
      {environment:1,issuerTaxId:1,requestId:1},
      {invoiceId:1},
    ],
    history: [{environment:1,issuerTaxId:1,encf:1}],
  };
  for (const [name, required] of Object.entries(req)) {
    if (!Array.isArray(indexesByCollection[name]) || required.some(k => !hasExactUniqueIndex(indexesByCollection[name], k))) {
      throw new Error('H1B_INDICES_UNICOS_NO_VERIFICADOS_' + name.toUpperCase());
    }
  }
}
