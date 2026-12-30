/**
 * IMPRECO H1-A: reglas puras para rangos e-NCF.
 * No tienen IO, acceso a DGII, MongoDB ni efectos de numeración.
 * Las autorizaciones siempre proceden de DGII; ningún método crea rangos oficiales.
 */

export const PILOT_ENVIRONMENT = 'testecf';
export const SEQUENCE_TYPES = Object.freeze(['E31', 'E32', 'E33', 'E34']);
export const SEQUENCE_LIMIT = 9_999_999_999;

export class SequenceRuleError extends Error {
  constructor(code) {
    super(code);
    this.name = 'SequenceRuleError';
    this.code = code;
  }
}

export function assertPilotEnvironment(environment) {
  if (environment !== PILOT_ENVIRONMENT) throw new SequenceRuleError('SOLO_TESTECF_H1');
  return environment;
}

export function assertRnc(rnc) {
  if (typeof rnc !== 'string' || !/^(\d{9}|\d{11})$/.test(rnc)) {
    throw new SequenceRuleError('RNC_EMISOR_INVALIDO');
  }
  return rnc;
}

export function assertSequenceType(type) {
  if (!SEQUENCE_TYPES.includes(type)) throw new SequenceRuleError('TIPO_ECF_NO_HABILITADO_H1');
  return type;
}

export function assertSequenceNumber(number) {
  if (!Number.isSafeInteger(number) || number < 1 || number > SEQUENCE_LIMIT) {
    throw new SequenceRuleError('SECUENCIA_INVALIDA');
  }
  return number;
}

export function formatEncf(type, number) {
  assertSequenceType(type);
  assertSequenceNumber(number);
  return `${type}${String(number).padStart(10, '0')}`;
}

export function parseEncf(encf) {
  if (typeof encf !== 'string') throw new SequenceRuleError('E_NCF_INVALIDO');
  const match = /^E(31|32|33|34)(\d{10})$/.exec(encf);
  if (!match) throw new SequenceRuleError('E_NCF_INVALIDO');
  const number = Number(match[2]);
  assertSequenceNumber(number);
  return Object.freeze({ type: `E${match[1]}`, number });
}

export function assertIsoDay(value) {
  if (value === null || value === undefined) return null;
  if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(value)) throw new SequenceRuleError('FECHA_RANGO_INVALIDA');
  const [y,m,d] = value.split('-').map(Number);
  const date = new Date(Date.UTC(y,m-1,d));
  if (date.getUTCFullYear() !== y || date.getUTCMonth() !== m-1 || date.getUTCDate() !== d) {
    throw new SequenceRuleError('FECHA_RANGO_INVALIDA');
  }
  return value;
}

/**
 * @param {{environment: string, issuerTaxId: string, type: string, startNumber: number, endNumber: number,
 * nextNumber?: number, validFrom?: string|null, expiresOn?: string|null}} input
 */
export function validateRangeDefinition(input) {
  if (!input || typeof input !== 'object') throw new SequenceRuleError('RANGO_INVALIDO');
  assertPilotEnvironment(input.environment);
  assertRnc(input.issuerTaxId);
  assertSequenceType(input.type);
  assertSequenceNumber(input.startNumber);
  assertSequenceNumber(input.endNumber);
  if (input.startNumber > input.endNumber) throw new SequenceRuleError('INICIO_MAYOR_QUE_FIN');
  const nextNumber = input.nextNumber ?? input.startNumber;
  if (!Number.isSafeInteger(nextNumber) || nextNumber < input.startNumber || nextNumber > input.endNumber + 1) {
    throw new SequenceRuleError('SIGUIENTE_FUERA_DE_RANGO');
  }
  const validFrom = assertIsoDay(input.validFrom ?? null);
  const expiresOn = assertIsoDay(input.expiresOn ?? null);
  if (validFrom !== null && expiresOn !== null && validFrom > expiresOn) {
    throw new SequenceRuleError('VIGENCIA_INCONSISTENTE');
  }
  return Object.freeze({
    environment: input.environment, issuerTaxId: input.issuerTaxId, type: input.type,
    startNumber: input.startNumber, endNumber: input.endNumber, nextNumber,
    validFrom, expiresOn,
  });
}

/** La verificación de solapamiento no sustituye el bloqueo transaccional en Mongo. */
export function rangesOverlap(a, b) {
  if (a.environment !== b.environment || a.issuerTaxId !== b.issuerTaxId || a.type !== b.type) return false;
  return a.startNumber <= b.endNumber && b.startNumber <= a.endNumber;
}

export function assertNoRangeOverlap(candidate, ranges) {
  for (const current of ranges) {
    if (rangesOverlap(candidate, current)) throw new SequenceRuleError('RANGOS_SUPERPUESTOS');
  }
}

/** Fecha expresamente suministrada por quien ejecuta; no depende del reloj del equipo. */
export function rangeAvailability(range, todayIso) {
  const today = assertIsoDay(todayIso);
  if (today === null) throw new SequenceRuleError('FECHA_RANGO_INVALIDA');
  if (range.state !== 'active') return Object.freeze({ available: false, reason: 'RANGO_NO_ACTIVO' });
  if (range.authorizationVerified !== true || range.exclusiveOwnershipVerified !== true || range.reconciled !== true) {
    return Object.freeze({ available: false, reason: 'RANGO_SIN_AUTORIZACION_Y_CONCILIACION' });
  }
  if (range.validFrom && range.validFrom > today) return Object.freeze({ available: false, reason: 'RANGO_AUN_NO_VIGENTE' });
  if (range.expiresOn && range.expiresOn < today) return Object.freeze({ available: false, reason: 'RANGO_VENCIDO' });
  if (range.nextNumber > range.endNumber) return Object.freeze({ available: false, reason: 'RANGO_AGOTADO' });
  return Object.freeze({ available: true, reason: 'DISPONIBLE' });
}

/**
 * Devuelve candidatos por inicio cronológico, sin incrementar contadores.
 * El servidor DEBE aplicar una actualización atómica y guardar la reserva en transacción.
 */
export function eligibleRanges(ranges, env, rnc, type, todayIso) {
  assertPilotEnvironment(env); assertRnc(rnc); assertSequenceType(type);
  return [...ranges]
    .filter(r => r.environment === env && r.issuerTaxId === rnc && r.type === type && rangeAvailability(r, todayIso).available)
    .sort((a,b) => a.startNumber - b.startNumber || String(a._id ?? '').localeCompare(String(b._id ?? '')));
}
