/**
 * H1-C/B: proyección pura para la pantalla administrativa. No modifica datos.
 * "Restantes" es un dato del contador, NO secuencias confirmadas por la DGII.
 */
import { assertIsoDay, rangeAvailability, SEQUENCE_TYPES } from './rules.mjs';

const nonneg = value => Number.isSafeInteger(value) && value >= 0;
const id = row => String(row?._id ?? row?.id ?? '');
const fiscalIdentity = row => `${row.environment}|${row.issuerTaxId}|${row.type}`;

/**
 * Las proyecciones llegan del driver de MongoDB como Document (campos dinámicos).
 * Tipamos explícitamente las listas de entrada para que sus valores por defecto
 * [] NO se infieran como never[] en TypeScript. La proyección de salida sigue
 * siendo solo de lectura; no cambia ninguna operación ni validación fiscal.
 *
 * @typedef {Record<string, unknown>} DashboardMongoRow
 * @typedef {{ _id?: unknown, rangeId?: unknown, count: number }} DashboardReservationCountRow
 *
 * @param {{
 *   issuers?: DashboardMongoRow[],
 *   ranges?: DashboardMongoRow[],
 *   controls?: DashboardMongoRow[],
 *   reservationCounts?: DashboardReservationCountRow[],
 *   externalHistoryCount?: number,
 *   todayIso: string,
 *   truncated?: boolean
 * }} input
 */
export function buildSequenceDashboard({ issuers = [], ranges = [], controls = [], reservationCounts = [], externalHistoryCount = 0, todayIso, truncated = false }) {
  if (!assertIsoDay(todayIso)) throw new Error('H1C_FECHA_INVALIDA');
  if (!nonneg(externalHistoryCount)) throw new Error('H1C_HISTORICO_INVALIDO');
  const issuerMap = new Map(issuers.map(x => [`${x.environment}|${x.issuerTaxId}`, x]));
  const controlMap = new Map(controls.map(x => [fiscalIdentity(x), x]));
  const counts = new Map(reservationCounts.map(x => [String(x._id ?? x.rangeId), x.count]));
  const alerts = [];
  const publicIssuers = issuers.map(row => ({
    id: id(row), issuerTaxId: row.issuerTaxId, legalName: row.legalName,
    status: row.status, environment: row.environment,
  })).sort((a,b) => a.issuerTaxId.localeCompare(b.issuerTaxId));
  const publicRanges = ranges.map(row => {
    const numeric = [row.startNumber,row.endNumber,row.nextNumber].every(nonneg) &&
      row.startNumber >= 1 && row.startNumber <= row.endNumber &&
      row.nextNumber >= row.startNumber && row.nextNumber <= row.endNumber+1;
    const key = fiscalIdentity(row);
    const issuer = issuerMap.get(`${row.environment}|${row.issuerTaxId}`);
    const control = controlMap.get(key);
    const issues = [];
    if (!issuer) issues.push('EMISOR_NO_ENCONTRADO');
    if (!control) issues.push('CONTROL_NO_ENCONTRADO');
    if (!numeric) issues.push('CONTADOR_INVALIDO');
    if (row.state === 'active' && !(row.authorizationVerified === true && row.exclusiveOwnershipVerified === true && row.reconciled === true && row.reviewedBy && row.reviewedAt)) {
      issues.push('RANGO_ACTIVO_SIN_VERIFICACIONES');
    }
    const availability = numeric ? rangeAvailability(row,todayIso) : {available:false,reason:'CONTADOR_INVALIDO'};
    // Son condiciones básicas para el informe. NO certifican disponibilidad DGII ni índices MongoDB.
    const basicChecks = issues.length === 0 && availability.available &&
      issuer.status === 'verified' && control.state === 'ready';
    const persistedReservations = counts.get(id(row)) ?? 0;
    if (!nonneg(persistedReservations)) issues.push('RESERVAS_INVALIDAS');
    if (issues.length) alerts.push({ rangeId:id(row), code:issues.join(', ') });
    return {
      id:id(row), issuerTaxId:row.issuerTaxId, type:row.type, state:row.state,
      startNumber:row.startNumber, endNumber:row.endNumber,
      nextNumber:numeric && row.nextNumber <= row.endNumber ? row.nextNumber : null,
      remaining:numeric ? Math.max(0,row.endNumber-row.nextNumber+1) : 0,
      advanced:numeric ? row.nextNumber-row.startNumber : 0,
      persistedReservations:nonneg(persistedReservations)?persistedReservations:0,
      validFrom:row.validFrom ?? null, expiresOn:row.expiresOn ?? null,
      authorizationReference:row.authorizationReference ?? null,
      checks:{ authorization:row.authorizationVerified===true,
        exclusive:row.exclusiveOwnershipVerified===true, reconciliation:row.reconciled===true },
      issuerStatus:issuer?.status ?? 'missing', controlState:control?.state ?? 'missing',
      basicChecks, reason:issues[0] ?? (!availability.available ? availability.reason :
        issuer?.status!=='verified'?'EMISOR_NO_VERIFICADO':control?.state!=='ready'?'CONTROL_NO_LISTO':'CONDICIONES_BÁSICAS_COMPLETAS'),
      issues,
    };
  }).sort((a,b)=>a.issuerTaxId.localeCompare(b.issuerTaxId)||a.type.localeCompare(b.type)||a.startNumber-b.startNumber);

  // Los mismos RNC/tipo pueden tener varios rangos secuenciales, pero jamás se solapan.
  for (let i=1;i<publicRanges.length;i++) {
    const a=publicRanges[i-1],b=publicRanges[i];
    if (a.issuerTaxId===b.issuerTaxId && a.type===b.type && a.endNumber>=b.startNumber) {
      a.basicChecks=false; b.basicChecks=false;
      a.reason='RANGOS_SUPERPUESTOS'; b.reason='RANGOS_SUPERPUESTOS';
      alerts.push({rangeId:b.id,code:'RANGOS_SUPERPUESTOS'});
    }
  }
  const visibleRangeIds = new Set(publicRanges.map(x=>x.id));
  for (const [rangeId,count] of counts) {
    if (count > 0 && !visibleRangeIds.has(rangeId)) alerts.push({rangeId,code:'RESERVAS_SIN_RANGO_VISIBLE'});
  }
  const matrix = publicIssuers.flatMap(issuer => SEQUENCE_TYPES.map(type => {
    const subset=publicRanges.filter(r=>r.issuerTaxId===issuer.issuerTaxId&&r.type===type);
    return { issuerTaxId:issuer.issuerTaxId,type,rangeCount:subset.length,
      remainingByCounter:subset.reduce((n,r)=>n+r.remaining,0),
      persistedReservations:subset.reduce((n,r)=>n+r.persistedReservations,0),
      basicCheckedRanges:subset.filter(r=>r.basicChecks).length };
  }));
  return {
    environment:'testecf',todayIso,truncated:Boolean(truncated),
    issuers:publicIssuers,ranges:publicRanges,matrix,
    externalHistoryCount,alerts,
    // No equivale a "facturas aceptadas": pueden ser reservadas, bloqueadas o desconocidas.
    reservationCount:publicRanges.reduce((n,r)=>n+r.persistedReservations,0),
    transmissionEnabled:false,
  };
}
